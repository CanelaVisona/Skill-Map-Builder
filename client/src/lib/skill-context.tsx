import { createContext, useContext, useState, useEffect, useRef } from "react";
import { Music, Trophy, BookOpen, Home } from "lucide-react";
import { isCumbreCelebration, CUMBRE_CELEBRATION_MS } from "@/components/QuestUpdatedCelebration";
import { useAreaXpPopup } from "@/lib/area-xp-popup-context";
import { calculateLevelProgressPercentage, countMasteredSkillsInLevel, countSkillsInLevel } from "@/lib/area-progress";
import { beginPopupChain, endPopupChain, getPopupBusyDelay, getRawPopupBusyDelay, hasPendingPopupChain, markPopupActive, POPUP_VISIBLE_MS } from "@/lib/popup-coordinator";
import { getCurrentTimeSlotKey } from "@/lib/useTodayTaskSlots";
import { playLevelUpSound } from "@/lib/sound";
import { makeLastCreatedSubSkillFinal, fetchSubSkills } from "@/lib/subskill-tree";

// Best-effort: places a just-confirmed node into today's matching "Tareas de hoy" time
// slot (mañana/mediodía/tarde/noche) based on the hour it was confirmed at. Fire-and-forget,
// since a failure here shouldn't block the confirmation itself — the node just falls back
// to "Sin asignar" and can still be moved manually.
// Un nodo planeado para hoy ya es parte de "Tareas de hoy" (en su franja y posición, o en
// "Sin asignar"): confirmarlo no lo mueve de lugar, así que no se le asigna nada.
function assignTodayTaskSlotForConfirmedNode(skillId: string, plannedDate?: string | null) {
  if (plannedDate === getTodayStr()) return;
  fetch("/api/today-task-slots", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      date: getTodayStr(),
      taskType: "node",
      taskId: skillId,
      slot: getCurrentTimeSlotKey(),
      // Si el nodo ya estaba en una franja de hoy, confirmarlo no lo mueve de lugar.
      keepExisting: true,
      // Entra antes de la primera tarea pendiente de la franja (lo hecho arriba, lo pendiente
      // al final), sin mover nada de lo que ya estaba.
      position: "beforePending",
      tzOffsetMinutes: new Date().getTimezoneOffset(),
    }),
  }).catch(error => {
    console.error("Error assigning today task slot for confirmed node:", error);
  });
}

function getTodayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export type SkillStatus = "locked" | "available" | "mastered";

export interface Skill {
  id: string;
  areaId?: string;
  projectId?: string;
  parentSkillId?: string;
  title: string;
  description: string;
  feedback?: string;
  status: SkillStatus;
  x: number;
  y: number;
  dependencies: string[];
  manualLock?: number;
  isFinalNode?: number;
  isAutoComplete?: number;
  hasCompletionStar?: number;
  isSideQuest?: number;
  isReflection?: number;
  reflectionPrompt?: string | null;
  reflectionEntries?: { date: string; time?: string; text: string }[] | null;
  level: number;
  levelPosition?: number;
  experiencePoints?: number;
  plannedDate?: string | null;
  plannedDuration?: number | null;
  completedAt?: string | null;
  plannedDurationManual?: number | null;
  plannedDeadline?: string | null;
  plannedStartTime?: string | null;
}

export interface Area {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  unlockedLevel: number;
  nextLevelToAssign: number;
  levelSubtitles: Record<string, string>;
  levelSubtitleDescriptions: Record<string, string>;
  endOfAreaLevel?: number;
  // Cumbres: niveles cuyo nodo final cierra un tramo (celebra pero no termina el área/quest).
  milestoneLevels?: number[] | null;
  // Nombre de cada cumbre, por nivel.
  milestoneTitles?: Record<string, string> | null;
  currentXp: number;
  skills: Skill[];
  // "Próximos": queued for later, hidden from the menu until activated.
  upcoming?: 0 | 1 | null;
  scheduledUnlockAt?: string | null;
}

export interface Project {
  id: string;
  name: string;
  icon: string;
  description: string;
  unlockedLevel: number;
  nextLevelToAssign: number;
  levelSubtitles: Record<string, string>;
  levelSubtitleDescriptions: Record<string, string>;
  endOfAreaLevel?: number;
  // Cumbres: niveles cuyo nodo final cierra un tramo (celebra pero no termina el área/quest).
  milestoneLevels?: number[] | null;
  // Nombre de cada cumbre, por nivel.
  milestoneTitles?: Record<string, string> | null;
  currentXp: number;
  skills: Skill[];
  questType?: "main" | "side" | "emergent" | "experience";
  // "Próximos": queued for later, hidden from the menu until activated.
  upcoming?: 0 | 1 | null;
  scheduledUnlockAt?: string | null;
}

export interface GlobalSkill {
  id: string;
  userId: string;
  name: string;
  description?: string;
  areaId?: string | null;
  projectId?: string | null;
  parentSkillId?: string | null;
  currentXp: number;
  level: number;
  goalXp: number;
  completed: boolean | number;
  completedAt?: string | null;
  plannedDurationManual?: number | null;
  plannedDeadline?: string | null;
  plannedStartTime?: string | null;
  // Medallion visual customization (Journal → Skills grid) — all optional.
  icon?: string | null;
  shape?: "diamond_classic" | "diamond_ornate" | "medallion" | "insignia";
  material?: "iron" | "steel" | "silver" | "aged_gold" | "stone" | "leather" | "custom";
  rarity?: "common" | "uncommon" | "rare" | "epic" | "legendary";
  accentColor?: string | null;
  glow?: 0 | 1 | null;
  nodeSize?: "small" | "normal" | "large";
  createdAt: string;
  updatedAt: string;
}

interface ParentSkillInfo {
  id: string;
  title: string;
}

interface SkillTreeContextType {
  areas: Area[];
  activeAreaId: string;
  setActiveAreaId: (id: string) => void;
  toggleSkillStatus: (areaId: string, skillId: string) => void;
  toggleProjectSkillStatus: (projectId: string, skillId: string) => void;
  addSkill: (areaId: string, skill: Omit<Skill, "id">) => void;
  updateSkill: (areaId: string, skillId: string, updates: { title?: string; description?: string; feedback?: string; experiencePoints?: number; plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; reflectionPrompt?: string; reflectionEntries?: { date: string; time?: string; text: string }[]; isReflection?: 0 | 1; isSideQuest?: 0 | 1 }) => void;
  deleteSkill: (areaId: string, skillId: string) => void;
  toggleLock: (areaId: string, skillId: string) => void;
  moveSkill: (areaId: string, skillId: string, direction: "up" | "down") => void;
  moveSkillToLevel: (areaId: string, skillId: string, targetLevel: number) => Promise<void>;
  changeSkillLevel: (areaId: string, skillId: string, targetLevel: number) => Promise<boolean>;
  reorderSkillWithinLevel: (areaId: string, skillId: string, direction: "up" | "down") => Promise<void>;
  swapAreaLevels: (areaId: string, levelA: number, levelB: number) => Promise<void>;
  addExtraAreaLevel: (areaId: string) => Promise<boolean>;
  deleteAreaLevel: (areaId: string, level: number) => Promise<void>;
  updateProjectSkill: (projectId: string, skillId: string, updates: { title?: string; description?: string; feedback?: string; experiencePoints?: number; plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; reflectionPrompt?: string; reflectionEntries?: { date: string; time?: string; text: string }[]; isReflection?: 0 | 1; isSideQuest?: 0 | 1 }) => void;
  deleteProjectSkill: (projectId: string, skillId: string) => void;
  toggleProjectLock: (projectId: string, skillId: string) => void;
  moveProjectSkill: (projectId: string, skillId: string, direction: "up" | "down") => void;
  moveProjectSkillToLevel: (projectId: string, skillId: string, targetLevel: number) => Promise<void>;
  changeProjectSkillLevel: (projectId: string, skillId: string, targetLevel: number) => Promise<boolean>;
  reorderProjectSkillWithinLevel: (projectId: string, skillId: string, direction: "up" | "down") => Promise<void>;
  swapProjectLevels: (projectId: string, levelA: number, levelB: number) => Promise<void>;
  addExtraProjectLevel: (projectId: string) => Promise<boolean>;
  deleteProjectLevel: (projectId: string, level: number) => Promise<void>;
  createArea: (name: string, description: string, icon: string) => Promise<void>;
  deleteArea: (areaId: string) => Promise<void>;
  archiveArea: (areaId: string) => Promise<void>;
  unarchiveArea: (areaId: string) => Promise<void>;
  archivedAreas: Area[];
  loadArchivedAreas: () => Promise<void>;
  activeArea: Area | undefined;
  isLoading: boolean;
  projects: Project[];
  mainQuests: Project[];
  activeProjectId: string;
  setActiveProjectId: (id: string) => void;
  activeProject: Project | undefined;
  createProject: (name: string, description: string, icon: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  archiveProject: (projectId: string) => Promise<void>;
  unarchiveProject: (projectId: string) => Promise<void>;
  archivedProjects: Project[];
  archivedMainQuests: Project[];
  loadArchivedProjects: () => Promise<void>;
  activeParentSkillId: string | null;
  parentSkillStack: ParentSkillInfo[];
  subSkills: Skill[];
  enterSubSkillTree: (skillId: string, skillTitle: string) => Promise<void>;
  exitSubSkillTree: () => void;
  refreshSubSkills: () => Promise<void>;
  toggleSubSkillStatus: (skillId: string) => void;
  updateSubSkill: (skillId: string, updates: { title?: string; description?: string; feedback?: string; experiencePoints?: number; plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; reflectionPrompt?: string; reflectionEntries?: { date: string; time?: string; text: string }[]; isReflection?: 0 | 1; isSideQuest?: 0 | 1 }) => void;
  deleteSubSkill: (skillId: string) => void;
  toggleSubSkillLock: (skillId: string) => void;
  moveSubSkill: (skillId: string, direction: "up" | "down") => void;
  deleteSubSkillTree: () => Promise<void>;
  addSkillBelow: (areaId: string, skillId: string, title?: string, copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; isSideQuest?: 0 | 1; isReflection?: 0 | 1 }) => Promise<void>;
  addProjectSkillBelow: (projectId: string, skillId: string, title?: string, copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; isSideQuest?: 0 | 1; isReflection?: 0 | 1 }) => Promise<void>;
  addSubSkillBelow: (skillId: string, title?: string, copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; isSideQuest?: 0 | 1; isReflection?: 0 | 1 }) => Promise<void>;
  addSideQuestNode: (kind: "area" | "project" | "sub", parentId: string, skillId: string) => Promise<void>;
  // fillUnnamed (default true): si el desbloqueado no tiene nombre se le pone el título, y el
  // primer nodo sin nombre que queda después del nuevo se borra. En false, solo se inserta.
  addSkillInPlaceOfAvailable: (kind: "area" | "project", parentId: string, title: string, copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; isReflection?: 0 | 1; reflectionPrompt?: string }, options?: { fillUnnamed?: boolean }) => Promise<Skill | null>;
  // Le pone el título (y los campos) al primer nodo sin nombre del árbol, sin sumar nodos.
  addSkillInFirstUnnamed: (kind: "area" | "project", parentId: string, title: string, copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; isReflection?: 0 | 1; reflectionPrompt?: string }) => Promise<Skill | null>;
  materializePendingEventNodes: () => Promise<void>;
  // Relee áreas y quests del server (p.ej. después de cambiar estados de nodos por fuera del árbol).
  refreshSkillTrees: () => Promise<void>;
  duplicateSkill: (areaId: string, skill: Skill) => Promise<void>;
  duplicateProjectSkill: (projectId: string, skill: Skill) => Promise<void>;
  duplicateSubSkill: (skill: Skill) => Promise<void>;
  addSiblingSkill: (areaId: string, skill: Skill) => Promise<void>;
  addSiblingProjectSkill: (projectId: string, skill: Skill) => Promise<void>;
  addSiblingSubSkill: (skill: Skill) => Promise<void>;
  updateLevelSubtitle: (areaId: string, level: number, subtitle: string, description?: string) => Promise<void>;
  updateProjectLevelSubtitle: (projectId: string, level: number, subtitle: string, description?: string) => Promise<void>;
  toggleFinalNode: (areaId: string, skillId: string) => Promise<void>;
  toggleProjectFinalNode: (projectId: string, skillId: string) => Promise<void>;
  toggleMilestone: (areaId: string, skillId: string, title?: string) => Promise<void>;
  toggleProjectMilestone: (projectId: string, skillId: string, title?: string) => Promise<void>;
  toggleSubSkillFinalNode: (skillId: string) => Promise<void>;
  showCompleted: boolean;
  questCompletedCelebration: { name: string; type: "area" | "project" } | null;
  questCelebrationText: string | null;
  showQuestUpdatedPopup: boolean;
  hideQuestUpdatedPopup: () => void;
  updateAreaDetails: (areaId: string, updates: { name?: string; description?: string; icon?: string }) => Promise<void>;
  updateProjectDetails: (projectId: string, updates: { name?: string; description?: string; icon?: string }) => Promise<void>;
  // "Próximos": move a quest in/out of the queued-for-later list, optionally scheduling
  // an auto-activation moment (ISO string). Passing upcoming=false activates it now.
  setQuestUpcoming: (kind: "area" | "project", id: string, upcoming: boolean, scheduledUnlockAt?: string | null) => Promise<void>;
  sideQuests: Project[];
  archivedSideQuests: Project[];
  createSideQuest: (name: string, description: string, icon: string) => Promise<void>;
  emergentQuests: Project[];
  archivedEmergentQuests: Project[];
  createEmergentQuest: (name: string, description: string, icon: string, firstNodeTitle: string, firstNodeAction: string) => Promise<void>;
  experienceQuests: Project[];
  archivedExperienceQuests: Project[];
  createExperienceQuest: (name: string, description: string, icon: string) => Promise<void>;
  // Global Skills for XP tracking
  globalSkills: GlobalSkill[];
  globalSkillsLoading: boolean;
  getGlobalSkillsForArea: (areaId: string) => GlobalSkill[];
  getGlobalSkillsForProject: (projectId: string) => GlobalSkill[];
  getSubSkillsOf: (parentSkillId: string) => GlobalSkill[];
  createGlobalSkill: (name: string, areaId?: string, projectId?: string, parentSkillId?: string) => Promise<GlobalSkill | null>;
  updateGlobalSkillName: (id: string, name: string) => Promise<GlobalSkill | null>;
  addXpToGlobalSkill: (id: string, xpAmount: number) => Promise<GlobalSkill | null>;
  addAreaXp: (areaOrProjectId: string, isProject: boolean, delta?: number) => Promise<boolean>;
  deleteGlobalSkill: (id: string) => Promise<void>;
  refetchGlobalSkills: () => Promise<void>;
}

export const SkillTreeContext = createContext<SkillTreeContextType | undefined>(undefined);

const iconMap: Record<string, any> = {
  Music,
  Trophy,
  BookOpen,
  Home,
};

// Used by swapAreaLevels/swapProjectLevels: when two levels swap contents, their nodes'
// `level` field changes but their `y` (vertical position) does not — left alone, the moved
// content keeps rendering at its old vertical spot instead of the spot that matches its new
// level number, which can put it far below/above levels that are numerically adjacent to it
// (e.g. a level moved up several slots keeps the highest y in the area, so it renders below
// levels that now come after it, or off past the visible window entirely). Reassign y so
// whichever level number ends up lower gets the smaller y values and vice versa, each group
// keeping its own internal top-to-bottom order — this keeps y monotonically increasing with
// level across the whole area/project, matching how the canvas and connections expect it.
function computeLevelSwapYUpdates(
  skillsA: { id: string; y: number }[],
  levelA: number,
  skillsB: { id: string; y: number }[],
  levelB: number
): Map<string, number> {
  const lowerLevel = Math.min(levelA, levelB);
  // Swapping reassigns skillsA to levelB and skillsB to levelA, so the group that ENDS UP
  // on the lower level number is whichever one originally sat on the higher one -- opposite
  // of levelA/levelB. Getting this backwards makes the y reassignment a no-op whenever the
  // two levels were already Y-contiguous in level-number order (the normal case), since each
  // group's original y values are already the smallest/largest N in the combined pool: the
  // level field flips but y doesn't, leaving the swapped-in content stranded at its old
  // vertical spot relative to its new neighbors.
  const lowerSkills = levelA === lowerLevel ? skillsB : skillsA;
  const higherSkills = levelA === lowerLevel ? skillsA : skillsB;

  const allYs = [...lowerSkills, ...higherSkills].map(s => s.y).sort((a, b) => a - b);
  const lowerYs = allYs.slice(0, lowerSkills.length);
  const higherYs = allYs.slice(lowerSkills.length);

  const lowerSorted = [...lowerSkills].sort((a, b) => a.y - b.y);
  const higherSorted = [...higherSkills].sort((a, b) => a.y - b.y);

  const yUpdates = new Map<string, number>();
  lowerSorted.forEach((s, i) => yUpdates.set(s.id, lowerYs[i]));
  higherSorted.forEach((s, i) => yUpdates.set(s.id, higherYs[i]));
  return yUpdates;
}

// The currently unlocked level may take part in a level swap only while nobody has made
// progress on it yet: the only mastered node allowed is Node 1 (the auto-mastered
// decoration node every level starts with).
// Nodos todavía sin nombre (los que se crean vacíos al armar un nivel o con un título por
// defecto): una tarea nueva puede ocupar el lugar de uno de ellos en vez de sumar un nodo más.
const UNNAMED_NODE_TITLES = new Set(["", "?", "Asigná un paso", "Next challenge", "Next objetive quest", "Objective quest"]);
// POST /api/projects ya crea los niveles 1 a 4 y los devuelve en newProject.skills; la llamada a
// generate-level de después solo devuelve el nivel 1. Usar solo esa respuesta dejaba al Designer
// viendo un único nivel (y su "agregar nivel" apuntaba al nivel 2, que ya existía).
function withAllCreatedLevels(newProject: { skills?: Skill[] }, levelOneSkills: Skill[]): Skill[] {
  const ids = new Set(levelOneSkills.map(s => s.id));
  return [...levelOneSkills, ...(newProject.skills ?? []).filter(s => !ids.has(s.id) && s.level !== 1)];
}

export const isUnnamedNode = (s: Pick<Skill, "status" | "isFinalNode" | "title">) =>
  s.status !== "mastered" && !s.isFinalNode && UNNAMED_NODE_TITLES.has((s.title || "").trim());

export const sortByTreeOrder = (a: Skill, b: Skill) => (a.level - b.level) || ((a.levelPosition || 0) - (b.levelPosition || 0));

// Nodo desbloqueado del árbol donde se inserta una tarea nueva (el primero de cada nivel no cuenta).
export const findAvailableNode = (sorted: Skill[]) => sorted.find(s => s.status === "available" && (s.levelPosition || 0) > 1);

export function isLevelWithoutProgress(skills: { level: number; status: string; levelPosition?: number | null; isAutoComplete?: number | null }[], level: number): boolean {
  return !skills.some(s => s.level === level && s.status === "mastered" && s.levelPosition !== 1 && s.isAutoComplete !== 1);
}

// When a swap moves content into/out of the currently unlocked level, each group takes on
// the fresh-level state shape of the slot it lands in (same as generateLevelWithSkills
// creates it): Node 1 mastered, Node 2 available, the rest locked. Without this, the
// content moved into the unlocked level would stay fully locked (nothing confirmable) and
// the content moved out would keep its "available" node while blocked.
function computeFreshLevelStatuses(skills: { id: string; y: number; levelPosition?: number | null }[]): Map<string, SkillStatus> {
  const sorted = [...skills].sort((a, b) => ((a.levelPosition ?? 0) - (b.levelPosition ?? 0)) || (a.y - b.y));
  const statuses = new Map<string, SkillStatus>();
  sorted.forEach((s, i) => statuses.set(s.id, i === 0 ? "mastered" : i === 1 ? "available" : "locked"));
  return statuses;
}

// Only sends a status when it actually changes: re-sending "mastered"/"available" makes the
// PATCH endpoint run its auto-unlock/re-lock side effects on neighbouring nodes.
function statusPatch(skill: { id: string; status: SkillStatus }, statusUpdates: Map<string, SkillStatus> | null) {
  const status = statusUpdates?.get(skill.id);
  return status && status !== skill.status ? { status, fromReorder: true } : {};
}

// Helper function to safely access dependencies as an array
function ensureDependenciesArray(deps: any): string[] {
  if (Array.isArray(deps)) return deps;
  if (typeof deps === 'string') {
    try {
      const parsed = JSON.parse(deps);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

const ROMAN_NUMERAL_VALUES: [number, string][] = [
  [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
  [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
  [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
];

function toRomanNumeral(num: number): string {
  let result = "";
  let remaining = num;
  for (const [value, numeral] of ROMAN_NUMERAL_VALUES) {
    while (remaining >= value) {
      result += numeral;
      remaining -= value;
    }
  }
  return result;
}

function fromRomanNumeral(roman: string): number | null {
  const digitValues: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  const upper = roman.toUpperCase();
  let total = 0;
  let previousValue = 0;
  for (let i = upper.length - 1; i >= 0; i--) {
    const value = digitValues[upper[i]];
    if (!value) return null;
    total += value < previousValue ? -value : value;
    previousValue = value;
  }
  return total > 0 ? total : null;
}

// Duplicating "Correr" gives "Correr II", duplicating "Correr II" gives "Correr III", etc.
// The source title's own trailing numeral (if any) is treated as the current count,
// defaulting to 1 (implicit "I") when the title carries no numeral yet.
function getNextDuplicateTitle(sourceTitle: string): string {
  const trimmed = sourceTitle.trim();
  if (!trimmed) return trimmed;

  const match = trimmed.match(/^(.*?)\s+([IVXLCDM]+)$/i);
  if (match) {
    const numeral = fromRomanNumeral(match[2]);
    if (numeral !== null) {
      return `${match[1]} ${toRomanNumeral(numeral + 1)}`;
    }
  }
  return `${trimmed} ${toRomanNumeral(2)}`;
}

// Sibling nodes use a plain "+N" counter instead of the roman-numeral scheme above:
// adding a sibling to "Hola" gives "Hola +1", adding a sibling to "Hola +1" gives "Hola +2", etc.
function getNextSiblingTitle(sourceTitle: string): string {
  const trimmed = sourceTitle.trim();
  if (!trimmed) return trimmed;

  const match = trimmed.match(/^(.*?)\s+\+(\d+)$/);
  if (match) {
    return `${match[1]} +${parseInt(match[2], 10) + 1}`;
  }
  return `${trimmed} +1`;
}

export function SkillTreeProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [areas, setAreas] = useState<Area[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [archivedAreas, setArchivedAreas] = useState<Area[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<Project[]>([]);
  const [activeAreaId, setActiveAreaId] = useState<string>("");
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [activeParentSkillId, setActiveParentSkillId] = useState<string | null>(null);
  const [parentSkillStack, setParentSkillStack] = useState<ParentSkillInfo[]>([]);
  const [subSkills, setSubSkills] = useState<Skill[]>([]);
  const [showCompleted, setShowCompleted] = useState(false);
  const [questCompletedCelebration, setQuestCompletedCelebration] = useState<{ name: string; type: "area" | "project" } | null>(null);
  const [questCelebrationText, setQuestCelebrationText] = useState<string | null>(null);
  const [showQuestUpdatedPopup, setShowQuestUpdatedPopup] = useState(false);
  // Gates the auto-unlock of the next node so it only happens once the "Quest updated!"
  // pop-up has finished showing (and disappeared) for the node that was just confirmed --
  // instead of unlocking instantly, which used to happen well before the pop-up even
  // appeared. Closed right when a regular (non-final) node is mastered, reopened when
  // triggerQuestUpdated's own timer hides the pop-up.
  const [unlockGateOpen, setUnlockGateOpen] = useState(true);
  const [globalSkills, setGlobalSkills] = useState<GlobalSkill[]>([]);
  const [globalSkillsLoading, setGlobalSkillsLoading] = useState(true);
  const isReordering = useRef(false);
  // Skill ids currently mid-way through a final-node "opening a new level" confirm: the node's
  // own local status flip to "mastered" (and the level-completed "all nodes orange" cue that
  // depends on it) is deliberately held back until the "¡Subiste de nivel!" banner appears (see
  // isOpeningNewLevel below), and the new level's own nodes are held back further still, until
  // that banner disappears. The server already has the node as mastered from the very first
  // PATCH, so a re-tap on it during that window (while it still LOOKS unconfirmed client-side)
  // would otherwise re-enter this same confirm flow -- double-granting XP, re-triggering the
  // banner, etc. This closes that window off entirely instead.
  const pendingFinalConfirmIds = useRef<Set<string>>(new Set());

  const { showAreaXpPopup } = useAreaXpPopup();
  const areaQuestUpdatedDelayMs = 1600;
  const areaLevelUpDelayMs = 4300;
  const questCompletionArchiveDelayMs = 3000;
  // "Quest updated!" is plain text with no bar-fill animation to wait out (unlike
  // ExperienceGainPopup/AreaLevelGainPopup, which need POPUP_VISIBLE_MS as a floor for their
  // own progress-bar animations), so it can stay up for less than the shared POPUP_VISIBLE_MS
  // without cutting anything off. This is also exactly how long the next node stays gated
  // after this pop-up appears (see triggerQuestUpdated), so shortening it directly shortens
  // that wait.
  const questUpdatedVisibleMs = 900;

  const triggerCompleted = () => {
    setShowCompleted(true);
    setTimeout(() => setShowCompleted(false), 2000);
  };

  // Celebration shown when an area/project's star (final) node is mastered, right before
  // it gets archived into "Quests Conquistados" questCompletionArchiveDelayMs later.
  const triggerQuestCompletedCelebration = (name: string, type: "area" | "project") => {
    setQuestCompletedCelebration({ name, type });
    setTimeout(() => setQuestCompletedCelebration(null), questCompletionArchiveDelayMs);
  };

  // Marks every skill node (all levels) of a completed area with a permanent completion
  // star, visible even after the area is archived into "Quests Conquistados".
  const markAreaSkillsCompleted = async (areaId: string) => {
    try {
      await fetch(`/api/areas/${areaId}/mark-completion-star`, { method: "PATCH" });
      setAreas(prev => prev.map(a =>
        a.id === areaId ? { ...a, skills: a.skills.map(s => ({ ...s, hasCompletionStar: 1 })) } : a
      ));
    } catch (error) {
      console.error("Error marking area skills as completed:", error);
    }
  };

  // Same as markAreaSkillsCompleted, for projects/quests.
  const markProjectSkillsCompleted = async (projectId: string) => {
    try {
      await fetch(`/api/projects/${projectId}/mark-completion-star`, { method: "PATCH" });
      setProjects(prev => prev.map(p =>
        p.id === projectId ? { ...p, skills: p.skills.map(s => ({ ...s, hasCompletionStar: 1 })) } : p
      ));
    } catch (error) {
      console.error("Error marking project skills as completed:", error);
    }
  };

  // "¡Subiste de nivel!" al confirmar el nodo final que abre el siguiente nivel — mismo
  // tratamiento visual (QuestUpdatedCelebration) que la celebración de subida de nivel de
  // skills. Every call site passes this exact text (see triggerLevelUpBanner below), so this
  // is the one place a real level-up event happens -- the sound is triggered from here, not
  // from QuestUpdatedCelebration's own mount lifecycle, since that component is rendered at
  // two separate spots (area view / project view) and switching between them mid-celebration
  // would remount whichever one is now visible and replay the sound with no new level-up.
  // `onShow`/`onHide` let a caller synchronize something else with this banner's own
  // lifecycle -- used by the isOpeningNewLevel confirm path below to flip the confirmed node's
  // status to "mastered" (and the level-completed "all nodes orange" cue that depends on it)
  // right as the banner appears, and reveal the new level's own nodes only once it disappears.
  const triggerQuestCelebration = (text: string, onShow?: () => void, onHide?: () => void) => {
    // La cumbre se queda un poco más para que se vea su confetti (ver QuestUpdatedCelebration).
    const visibleMs = isCumbreCelebration(text) ? CUMBRE_CELEBRATION_MS : POPUP_VISIBLE_MS;
    markPopupActive(visibleMs);
    onShow?.();
    setQuestCelebrationText(text);
    playLevelUpSound();
    setTimeout(() => {
      setQuestCelebrationText(null);
      onHide?.();
    }, visibleMs);
  };

  const triggerLevelUpBanner = () => triggerQuestCelebration("¡Subiste de nivel!");

  // Various things can still be "in flight" when a node gets confirmed: the today-progress
  // pop-up reacts asynchronously (isPlannedForToday), and a chain of reward pop-ups (habit
  // XP/body, or the node's own staged xp/fuerza/poder from Step 3) may already be queued via
  // beginPopupChain/runPopupQueue. This is always the LAST thing shown for a confirm, so it
  // always waits its turn instead of only doing so when isPlannedForToday is set -- otherwise
  // it could win the race and show before pop-ups that were triggered moments earlier.
  // Re-checks on every attempt (rather than computing the wait once) since more pop-ups can
  // keep extending the "busy" window while this is polling.
  const runAfterPopupsClear = (fn: () => void) => {
    const attempt = () => {
      if (getPopupBusyDelay() > 0 || hasPendingPopupChain()) {
        setTimeout(attempt, getPopupBusyDelay() + 150);
        return;
      }
      fn();
    };
    setTimeout(attempt, 150);
  };

  // Same as runAfterPopupsClear, but only waits on busyUntil -- NOT on hasPendingPopupChain().
  // Used for the área/quest "progress bar filling up" pop-up, which has to show FIRST, ahead
  // of the node's own staged-reward chain (xp/fuerza/poderes/aprendizaje from Step 3, opened
  // synchronously via beginPopupChain in SkillNode.tsx's runConfirmSequence right as the node
  // confirm click happens). If this waited on the chain too, it would get stuck behind that
  // entire chain instead of leading it.
  // Usa el busy "crudo" (sin holdPopups): la barra de nivel sale incluso antes que el modal de
  // feedback post-confirmación, que la espera (ver node-confirm-feedback-context.tsx).
  const runAfterBusyClears = (fn: () => void) => {
    const attempt = () => {
      const delay = getRawPopupBusyDelay();
      if (delay > 0) {
        setTimeout(attempt, delay + 150);
        return;
      }
      fn();
    };
    setTimeout(attempt, 150);
  };

  // Every onHide callback handed to the pending/current "Quest updated!" (see
  // scheduleQuestUpdated below), so hideQuestUpdatedPopup (manual dismiss) can also fire them.
  // Cleared right after use so the popup's own setTimeout firing later doesn't call them a
  // second time.
  const questUpdatedHideCallbacks = useRef<Array<() => void>>([]);
  // True from the moment a "Quest updated!" is scheduled until it disappears. While set, any
  // further request just joins it (its onHide included) instead of queueing a second pop-up --
  // otherwise two confirms that both end up waiting on the same popup chain (e.g. behind the
  // post-confirm feedback modal) would each show their own "Quest updated!" back to back.
  const questUpdatedPending = useRef(false);
  // Bumped on every show, so a stale hide timer (from a pop-up already dismissed by hand)
  // can't hide a newer one early.
  const questUpdatedShowId = useRef(0);

  const finishQuestUpdated = () => {
    setShowQuestUpdatedPopup(false);
    // Reopen the unlock gate right as the pop-up disappears, so the next node becomes
    // available at that moment instead of the instant the node was confirmed.
    setUnlockGateOpen(true);
    questUpdatedPending.current = false;
    const callbacks = questUpdatedHideCallbacks.current;
    questUpdatedHideCallbacks.current = [];
    callbacks.forEach(cb => cb());
  };

  // "Quest updated!" al confirmar un nodo regular — de vuelta como pop-up (se había quitado),
  // ahora con la misma tarjeta/tamaño que ExperienceGainPopup y TodayProgressGainPopup en vez
  // del texto grande suelto que tenía originalmente.
  const triggerQuestUpdated = () => {
    const showId = ++questUpdatedShowId.current;
    markPopupActive(questUpdatedVisibleMs);
    setShowQuestUpdatedPopup(true);
    setTimeout(() => {
      if (questUpdatedShowId.current === showId && questUpdatedPending.current) finishQuestUpdated();
    }, questUpdatedVisibleMs);
  };

  // Shows "Quest updated!" after `delayMs`, once every other pop-up has cleared (it's always the
  // last thing shown for a confirm). `onHide` lets a caller synchronize something else (e.g.
  // refreshing the area/quest's XP total) with the exact moment this pop-up disappears, same
  // idea as triggerQuestCelebration's onShow/onHide.
  const scheduleQuestUpdated = (delayMs: number, onHide?: () => void) => {
    if (onHide) questUpdatedHideCallbacks.current.push(onHide);
    if (questUpdatedPending.current) return;
    questUpdatedPending.current = true;
    setTimeout(() => runAfterPopupsClear(triggerQuestUpdated), delayMs);
  };

  const hideQuestUpdatedPopup = () => {
    // Manual dismiss (tap outside) also counts as the pop-up "disappearing" -- reopen the
    // unlock gate right away instead of leaving it closed until the timer would've fired, and
    // fire whatever onHide is still pending the same way.
    if (questUpdatedPending.current) finishQuestUpdated();
    else setShowQuestUpdatedPopup(false);
  };

  const activeArea = Array.isArray(areas) ? areas.find(a => a.id === activeAreaId) : undefined;
  const activeProject = (Array.isArray(projects) ? projects.find(p => p.id === activeProjectId) : undefined) || 
                       (Array.isArray(archivedProjects) ? archivedProjects.find(p => p.id === activeProjectId) : undefined);
  
  const mainQuests = Array.isArray(projects) ? projects.filter(p => !p.questType || p.questType === "main") : [];
  const sideQuests = Array.isArray(projects) ? projects.filter(p => p.questType === "side") : [];
  const emergentQuests = Array.isArray(projects) ? projects.filter(p => p.questType === "emergent") : [];
  const experienceQuests = Array.isArray(projects) ? projects.filter(p => p.questType === "experience") : [];
  const archivedMainQuests = Array.isArray(archivedProjects) ? archivedProjects.filter(p => !p.questType || p.questType === "main") : [];
  const archivedSideQuests = Array.isArray(archivedProjects) ? archivedProjects.filter(p => p.questType === "side") : [];
  const archivedEmergentQuests = Array.isArray(archivedProjects) ? archivedProjects.filter(p => p.questType === "emergent") : [];
  const archivedExperienceQuests = Array.isArray(archivedProjects) ? archivedProjects.filter(p => p.questType === "experience") : [];

  const handleSetActiveAreaId = (id: string) => {
    setActiveAreaId(id);
    setActiveProjectId("");
  };

  const handleSetActiveProjectId = (id: string) => {
    setActiveProjectId(id);
    setActiveAreaId("");
  };

  // Auto-create 6 locked skills for each blocked level
  const ensureLockedLevelSkills = async (targetAreas: Area[], targetProjects: Project[]) => {
    console.warn('[ensureLockedLevelSkills] Starting - Areas:', targetAreas.length, 'Projects:', targetProjects.length);
    
    // Ensure areas have 3 locked levels ahead
    for (const area of targetAreas) {
      // IMPORTANT: nextLevelToAssign tracks which level number comes next to CREATE in DB
      // unlockedLevel is the highest UNLOCKED level
      // We want to maintain 3 LOCKED levels ahead
      const startLevel = Math.max(area.unlockedLevel + 1, area.nextLevelToAssign);
      const targetNextLevel = area.unlockedLevel + 3; // Last locked level = unlockedLevel + 3 (so 3 locked levels)
      const nextLevelToAssignInDb = targetNextLevel + 1; // Next number to assign after creating all locked levels
      
      console.warn(`[ensureLockedLevelSkills] Area "${area.name}" - unlockedLevel=${area.unlockedLevel}, nextLevelToAssign=${area.nextLevelToAssign}, startLevel=${startLevel}, targetNextLevel=${targetNextLevel}`);
      
      // Only create if we need more locked levels
      if (startLevel <= targetNextLevel) {
        console.warn(`[ensureLockedLevelSkills] Need to create levels ${startLevel} to ${targetNextLevel} for area "${area.name}"`);
        for (let level = startLevel; level <= targetNextLevel; level++) {
          console.warn(`[ensureLockedLevelSkills] Creating 6 skills for area "${area.name}", level ${level}`);
          
          // Find the last node from previous level for dependency
          const prevLevelSkills = area.skills.filter(s => s.level === level - 1);
          const lastNodeOfPrevLevel = prevLevelSkills.length > 0 
            ? prevLevelSkills.reduce((max, s) => s.y > max.y ? s : max)
            : null;

          // Create 6 locked placeholder nodes for this level
          for (let position = 1; position <= 6; position++) {
            const newSkill = {
              areaId: area.id,
              parentSkillId: null,
              title: "",
              description: "",
              feedback: "",
              status: "locked" as const,
              x: position * 150 - 100,
              y: position * 150,
              dependencies: position === 1 && lastNodeOfPrevLevel ? [lastNodeOfPrevLevel.id] : [],
              manualLock: 1,
              isFinalNode: 0,
              level,
              levelPosition: position,
              experiencePoints: 0
            };

            try {
              const response = await fetch("/api/skills", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newSkill)
              });

              if (response.ok) {
                const createdSkill = await response.json();
                console.warn(`[ensureLockedLevelSkills] ✓ Created skill for area "${area.name}" level ${level} position ${position}`);
                // Sync to local state
                setAreas(prev => prev.map(a => {
                  if (a.id === area.id) {
                    return { ...a, skills: [...a.skills, createdSkill] };
                  }
                  return a;
                }));
              } else {
                console.error(`[ensureLockedLevelSkills] ✗ Failed to create skill (status ${response.status})`);
              }
            } catch (error) {
              console.error(`[ensureLockedLevelSkills] Error creating skill:`, error);
            }
          }
        }
        
        // Update the area's nextLevelToAssign in the database
        try {
          const patchResult = await fetch(`/api/areas/${area.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nextLevelToAssign: nextLevelToAssignInDb })
          });
          if (patchResult.ok) {
            console.warn(`[ensureLockedLevelSkills] ✓ Updated area "${area.name}" nextLevelToAssign to ${nextLevelToAssignInDb}`);
          } else {
            console.error(`[ensureLockedLevelSkills] ✗ Failed to PATCH area (status ${patchResult.status})`);
          }
        } catch (error) {
          console.error(`[ensureLockedLevelSkills] Error PATCHING area:`, error);
        }
      } else {
        console.warn(`[ensureLockedLevelSkills] Area "${area.name}" already has enough locked levels`);
      }
      
      // REFETCH area from DB to get current skills before cleanup
      console.warn(`[ensureLockedLevelSkills] Refetching area "${area.name}" to get current skills...`);
      try {
        const areaRefetchResponse = await fetch(`/api/areas`, { credentials: "include" });
        if (areaRefetchResponse.ok) {
          const areasFromDb = await areaRefetchResponse.json();
          const refreshedArea = areasFromDb.find((a: Area) => a.id === area.id);
          if (refreshedArea) {
            console.warn(`[ensureLockedLevelSkills] Refreshed area "${area.name}": has ${refreshedArea.skills?.length || 0} skills in DB`);
            console.warn(`[ensureLockedLevelSkills] DEBUG: unlockedLevel=${area.unlockedLevel}, targetNextLevel=${targetNextLevel}`);
            
            // Debug: log all skill levels
            const allSkillLevels = ((refreshedArea.skills || []) as Skill[]).map((s) => s.level);
            console.warn(`[ensureLockedLevelSkills] DEBUG: All skill levels in area:`, allSkillLevels);
            
            // Clean up skills that are beyond targetNextLevel (remove extras) using FRESH data
            const skillsToDelete = ((refreshedArea.skills || []) as Skill[]).filter((s) => {
              const shouldDelete = s.level > targetNextLevel;
              if (shouldDelete) {
                console.warn(`[ensureLockedLevelSkills] DEBUG: Found skill to delete: id=${s.id}, level=${s.level}, type=${typeof s.level}, targetNextLevel=${targetNextLevel}, comparison=${s.level} > ${targetNextLevel}`);
              }
              return shouldDelete;
            });
            if (skillsToDelete.length > 0) {
              console.warn(`[ensureLockedLevelSkills] Deleting ${skillsToDelete.length} extra skills from area "${area.name}" beyond level ${targetNextLevel}`);
              for (const skill of skillsToDelete) {
                console.warn(`[ensureLockedLevelSkills] Attempting to delete skill: id=${skill.id}, level=${skill.level}, position=${skill.levelPosition}`);
                try {
                  const deleteResult = await fetch(`/api/skills/${skill.id}`, {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" }
                  });
                  if (deleteResult.ok) {
                    console.warn(`[ensureLockedLevelSkills] ✓ Deleted skill level ${skill.level} position ${skill.levelPosition}`);
                  } else {
                    console.error(`[ensureLockedLevelSkills] ✗ Failed to delete skill (status ${deleteResult.status})`);
                  }
                } catch (error) {
                  console.error(`[ensureLockedLevelSkills] Error deleting skill:`, error);
                }
              }
            } else {
              console.warn(`[ensureLockedLevelSkills] No skills to delete in area "${area.name}" (all skills are within proper range)`);
            }
            
            // IMPORTANT: Also fix nextLevelToAssign if it's higher than it should be
            const correctNextLevelToAssign = targetNextLevel + 1;
            if (refreshedArea.nextLevelToAssign !== correctNextLevelToAssign) {
              console.warn(`[ensureLockedLevelSkills] Correcting nextLevelToAssign: ${refreshedArea.nextLevelToAssign} -> ${correctNextLevelToAssign}`);
              try {
                const patchResult = await fetch(`/api/areas/${area.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ nextLevelToAssign: correctNextLevelToAssign })
                });
                if (patchResult.ok) {
                  console.warn(`[ensureLockedLevelSkills] ✓ Fixed nextLevelToAssign for "${area.name}"`);
                } else {
                  console.error(`[ensureLockedLevelSkills] ✗ Failed to fix nextLevelToAssign (status ${patchResult.status})`);
                }
              } catch (error) {
                console.error(`[ensureLockedLevelSkills] Error fixing nextLevelToAssign:`, error);
              }
            }
          } else {
            console.warn(`[ensureLockedLevelSkills] Could not find refreshed area data`);
          }
        }
      } catch (error) {
        console.error(`[ensureLockedLevelSkills] Error refetching area for cleanup:`, error);
      }
    }

    // Ensure projects have 3 locked levels ahead
    for (const project of targetProjects) {
      const startLevel = Math.max(project.unlockedLevel + 1, project.nextLevelToAssign);
      const targetNextLevel = project.unlockedLevel + 3; // 3 locked levels ahead
      const nextLevelToAssignInDb = targetNextLevel + 1;
      
      console.warn(`[ensureLockedLevelSkills] Project "${project.name}" - unlockedLevel=${project.unlockedLevel}, nextLevelToAssign=${project.nextLevelToAssign}, startLevel=${startLevel}, targetNextLevel=${targetNextLevel}`);
      
      if (startLevel <= targetNextLevel) {
        console.warn(`[ensureLockedLevelSkills] Need to create levels ${startLevel} to ${targetNextLevel} for project "${project.name}"`);
        for (let level = startLevel; level <= targetNextLevel; level++) {
          console.warn(`[ensureLockedLevelSkills] Creating 6 skills for project "${project.name}", level ${level}`);
          
          // Find the last node from previous level for dependency
          const prevLevelSkills = project.skills.filter(s => s.level === level - 1);
          const lastNodeOfPrevLevel = prevLevelSkills.length > 0 
            ? prevLevelSkills.reduce((max, s) => s.y > max.y ? s : max)
            : null;

          // Create 6 locked placeholder nodes for this level
          for (let position = 1; position <= 6; position++) {
            const newSkill = {
              projectId: project.id,
              parentSkillId: null,
              title: "",
              description: "",
              feedback: "",
              status: "locked" as const,
              x: position * 150 - 100,
              y: position * 150,
              dependencies: position === 1 && lastNodeOfPrevLevel ? [lastNodeOfPrevLevel.id] : [],
              manualLock: 1,
              isFinalNode: 0,
              level,
              levelPosition: position,
              experiencePoints: 0
            };

            try {
              const response = await fetch("/api/skills", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(newSkill)
              });

              if (response.ok) {
                const createdSkill = await response.json();
                console.warn(`[ensureLockedLevelSkills] ✓ Created skill for project "${project.name}" level ${level} position ${position}`);
                // Sync to local state
                setProjects(prev => prev.map(p => {
                  if (p.id === project.id) {
                    return { ...p, skills: [...p.skills, createdSkill] };
                  }
                  return p;
                }));
              } else {
                console.error(`[ensureLockedLevelSkills] ✗ Failed to create skill (status ${response.status})`);
              }
            } catch (error) {
              console.error(`[ensureLockedLevelSkills] Error creating skill:`, error);
            }
          }
        }
        
        // Update the project's nextLevelToAssign in the database
        try {
          const patchResult = await fetch(`/api/projects/${project.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nextLevelToAssign: nextLevelToAssignInDb })
          });
          if (patchResult.ok) {
            console.warn(`[ensureLockedLevelSkills] ✓ Updated project "${project.name}" nextLevelToAssign to ${nextLevelToAssignInDb}`);
          } else {
            console.error(`[ensureLockedLevelSkills] ✗ Failed to PATCH project (status ${patchResult.status})`);
          }
        } catch (error) {
          console.error(`[ensureLockedLevelSkills] Error PATCHING project:`, error);
        }
      } else {
        console.warn(`[ensureLockedLevelSkills] Project "${project.name}" already has enough locked levels`);
      }
      
      // REFETCH project from DB to get current skills before cleanup
      console.warn(`[ensureLockedLevelSkills] Refetching project "${project.name}" to get current skills...`);
      try {
        const projectRefetchResponse = await fetch(`/api/projects`, { credentials: "include" });
        if (projectRefetchResponse.ok) {
          const projectsFromDb = await projectRefetchResponse.json();
          const refreshedProject = projectsFromDb.find((p: Project) => p.id === project.id);
          if (refreshedProject) {
            console.warn(`[ensureLockedLevelSkills] Refreshed project "${project.name}": has ${refreshedProject.skills?.length || 0} skills in DB`);
            console.warn(`[ensureLockedLevelSkills] DEBUG: unlockedLevel=${project.unlockedLevel}, targetNextLevel=${targetNextLevel}`);
            
            // Debug: log all skill levels
            const allSkillLevels = ((refreshedProject.skills || []) as Skill[]).map((s) => s.level);
            console.warn(`[ensureLockedLevelSkills] DEBUG: All skill levels in project:`, allSkillLevels);
            
            // Clean up skills that are beyond targetNextLevel (remove extras) using FRESH data
            const skillsToDelete = ((refreshedProject.skills || []) as Skill[]).filter((s) => {
              const shouldDelete = s.level > targetNextLevel;
              if (shouldDelete) {
                console.warn(`[ensureLockedLevelSkills] DEBUG: Found skill to delete: id=${s.id}, level=${s.level}, type=${typeof s.level}, targetNextLevel=${targetNextLevel}, comparison=${s.level} > ${targetNextLevel}`);
              }
              return shouldDelete;
            });
            if (skillsToDelete.length > 0) {
              console.warn(`[ensureLockedLevelSkills] Deleting ${skillsToDelete.length} extra skills from project "${project.name}" beyond level ${targetNextLevel}`);
              for (const skill of skillsToDelete) {
                console.warn(`[ensureLockedLevelSkills] Attempting to delete skill: id=${skill.id}, level=${skill.level}, position=${skill.levelPosition}`);
                try {
                  const deleteResult = await fetch(`/api/skills/${skill.id}`, {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" }
                  });
                  if (deleteResult.ok) {
                    console.warn(`[ensureLockedLevelSkills] ✓ Deleted skill level ${skill.level} position ${skill.levelPosition}`);
                  } else {
                    console.error(`[ensureLockedLevelSkills] ✗ Failed to delete skill (status ${deleteResult.status})`);
                  }
                } catch (error) {
                  console.error(`[ensureLockedLevelSkills] Error deleting skill:`, error);
                }
              }
            } else {
              console.warn(`[ensureLockedLevelSkills] No skills to delete in project "${project.name}" (all skills are within proper range)`);
            }
            
            // IMPORTANT: Also fix nextLevelToAssign if it's higher than it should be
            const correctNextLevelToAssign = targetNextLevel + 1;
            if (refreshedProject.nextLevelToAssign !== correctNextLevelToAssign) {
              console.warn(`[ensureLockedLevelSkills] Correcting nextLevelToAssign: ${refreshedProject.nextLevelToAssign} -> ${correctNextLevelToAssign}`);
              try {
                const patchResult = await fetch(`/api/projects/${project.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ nextLevelToAssign: correctNextLevelToAssign })
                });
                if (patchResult.ok) {
                  console.warn(`[ensureLockedLevelSkills] ✓ Fixed nextLevelToAssign for "${project.name}"`);
                } else {
                  console.error(`[ensureLockedLevelSkills] ✗ Failed to fix nextLevelToAssign (status ${patchResult.status})`);
                }
              } catch (error) {
                console.error(`[ensureLockedLevelSkills] Error fixing nextLevelToAssign:`, error);
              }
            }
          } else {
            console.warn(`[ensureLockedLevelSkills] Could not find refreshed project data`);
          }
        }
      } catch (error) {
        console.error(`[ensureLockedLevelSkills] Error refetching project for cleanup:`, error);
      }
    }
    
    console.warn('[ensureLockedLevelSkills] ✓ Complete');
  };

  // Load areas and projects from API
  useEffect(() => {
    async function loadData() {
      try {
        const [areasResponse, projectsResponse, globalSkillsResponse] = await Promise.all([
          fetch("/api/areas", { credentials: "include" }),
          fetch("/api/projects", { credentials: "include" }),
          fetch("/api/global-skills", { credentials: "include" })
        ]);
        const areasData = await areasResponse.json();
        const projectsData = await projectsResponse.json();
        const globalSkillsData = await globalSkillsResponse.json();
        
        if (Array.isArray(areasData)) {
          // Normalize all first nodes before setting state
          const normalizedAreas = areasData.map((area: Area) => ({
            ...area,
            skills: ensureFirstNodeRules(area.skills)
          }));
          setAreas(normalizedAreas);
          if (normalizedAreas.length > 0 && !activeAreaId) {
            setActiveAreaId(normalizedAreas[0].id);
          }
        } else {
          setAreas([]);
        }
        
        if (Array.isArray(projectsData)) {
          // Normalize all first nodes before setting state
          const normalizedProjects = projectsData.map((project: Project) => ({
            ...project,
            skills: ensureFirstNodeRules(project.skills)
          }));
          setProjects(normalizedProjects);
        } else {
          setProjects([]);
        }

        if (Array.isArray(globalSkillsData)) {
          setGlobalSkills(globalSkillsData);
        } else {
          setGlobalSkills([]);
        }

        // Auto-create locked level skills is DISABLED
        // Levels are now created on-demand via /api/areas/:id/generate-level endpoint
      } catch (error) {
        console.error("Error loading data:", error);
      } finally {
        setIsLoading(false);
        setGlobalSkillsLoading(false);
      }
    }
    loadData();
  }, []);

  /**
   * Ensure first nodes are ALWAYS mastered with empty title
   * This is applied to any skill to guarantee consistency
   */
  const ensureFirstNodeRules = (skills: Skill[]): Skill[] => {
    return skills.map(s => {
      if (s.levelPosition === 1) {
        const normalized = { ...s, status: "mastered" as SkillStatus, title: "", isAutoComplete: 1 };
        // Log for debugging
        if (s.title !== "" || s.status !== "mastered" || s.isAutoComplete !== 1) {
          console.log('[ensureFirstNodeRules] Normalized first node:', {
            level: s.level,
            before: { title: s.title, status: s.status, isAutoComplete: s.isAutoComplete },
            after: { title: normalized.title, status: normalized.status, isAutoComplete: normalized.isAutoComplete }
          });
        }
        return normalized;
      }
      return s;
    });
  };

  // Full refresh of ALL areas from server
  // Used after critical operations that generate new levels or move nodes
  const refreshAllAreas = async (): Promise<void> => {
    try {
      console.log('[refreshAllAreas] Starting fetch from /api/areas');
      const response = await fetch("/api/areas", { credentials: "include" });
      if (!response.ok) return;
      const areasData = await response.json();
      if (!Array.isArray(areasData)) return;
      
      // DEBUG: Log raw server data before mapping
      console.log('[refreshAllAreas] Raw server data from /api/areas:', areasData.map(a => ({
        name: a.name,
        endOfAreaLevel: a.endOfAreaLevel,
        unlockedLevel: a.unlockedLevel,
        nextLevelToAssign: a.nextLevelToAssign
      })));
      
      const normalizedAreas = areasData.map((area: Area) => ({
        ...area,
        skills: ensureFirstNodeRules(area.skills || []),
        endOfAreaLevel: area.endOfAreaLevel
      }));
      
      // DEBUG: Log area with endOfAreaLevel value
      normalizedAreas.forEach(area => {
        console.log(`[refreshAllAreas] Area "${area.name}" - endOfAreaLevel: ${area.endOfAreaLevel}, skills: ${area.skills.length}:`, 
          area.skills.map(s => ({
            title: s.title,
            level: s.level,
            levelPosition: s.levelPosition,
            x: s.x,
            y: s.y,
            status: s.status
          }))
        );
      });
      
      setAreas(normalizedAreas);
      console.log(`[refreshAllAreas] ✓ Refreshed ${normalizedAreas.length} areas from server`);
    } catch (error) {
      console.error("[refreshAllAreas] Error:", error);
    }
  };

  // Full refresh of ALL projects from server
  // Used after critical operations that generate new levels or move nodes
  const refreshAllProjects = async (): Promise<void> => {
    try {
      const response = await fetch("/api/projects", { credentials: "include" });
      if (!response.ok) return;
      const projectsData = await response.json();
      if (!Array.isArray(projectsData)) return;
      const normalizedProjects = projectsData.map((project: Project) => ({
        ...project,
        skills: ensureFirstNodeRules(project.skills || [])
      }));
      setProjects(normalizedProjects);
      console.log(`[refreshAllProjects] ✓ Refreshed ${normalizedProjects.length} projects from server`);
    } catch (error) {
      console.error("[refreshAllProjects] Error:", error);
    }
  };

  const toggleSkillStatus = async (areaId: string, skillId: string) => {
    console.log(`[toggleSkillStatus] CALLED - areaId: ${areaId}, skillId: ${skillId}, timestamp: ${Date.now()}`);

    // Guard: a final-node confirm on this skill is still finishing its "¡Subiste de nivel!"
    // sequence -- see pendingFinalConfirmIds above.
    if (pendingFinalConfirmIds.current.has(skillId)) {
      console.log('[toggleSkillStatus] Blocked - final-node confirm still finishing');
      return;
    }

    // Guard: Node 1 should never be clickable
    const tempArea = areas.find(a => a.id === areaId);
    const tempSkill = tempArea?.skills.find(s => s.id === skillId);
    if (tempSkill && (tempSkill.isAutoComplete === 1 || tempSkill.levelPosition === 1)) {
      console.log('[toggleSkillStatus] Blocked - Node 1 is not clickable');
      return;
    }
    
    const area = areas.find(a => a.id === areaId);
    if (!area) return;
    
    const skill = area.skills.find(s => s.id === skillId);
    if (!skill) return;

    // Node 1 cannot be unconfirmed - it must always be mastered
    if (skill.isAutoComplete === 1 || skill.levelPosition === 1) {
      return;
    }

    // First node of any level is immutable - cannot be toggled
    if (skill.levelPosition === 1) {
      return;
    }

    const skillsInLevel = area.skills.filter(s => s.level === skill.level);
    const maxLevelPosition = Math.max(...skillsInLevel.map(s => s.levelPosition ?? 0));
    const isLastNodeOfLevel = skill.levelPosition === maxLevelPosition;
    const nodesSortedByPosition = [...skillsInLevel].sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0));
    const currentNodeIndexByPosition = nodesSortedByPosition.findIndex(s => s.id === skill.id);
    const predecessorByPosition = currentNodeIndexByPosition > 0 ? nodesSortedByPosition[currentNodeIndexByPosition - 1] : null;

    // Final node is always the current last node by position. Do NOT OR this with the
    // stored isFinalNode flag: that flag is only reassigned by the add/move/delete code
    // paths, so if any of them misses a case it goes stale and a non-final node would
    // wrongly be treated as final (see: confirming a middle node opening the next level).
    const isFinalNodeByPosition = isLastNodeOfLevel;

    // Confirmation gate: predecessor in levelPosition chain must be mastered
    if (skill.status === "available" && predecessorByPosition && predecessorByPosition.status !== "mastered") {
      return;
    }

    // NEW RULE: Node 1 of the active level cannot be unconfirmed
    // Node 1 is always auto-completed and is part of the active level presentation
    const isActiveLevel = skill.level === area.unlockedLevel;
    if (isActiveLevel && skill.levelPosition === 1 && skill.status === "mastered") {
      console.log(`[toggleSkillStatus] Cannot unconfirm Node 1 of active level`);
      return; // Block unconfirm of active Node 1
    }

    // Check if next node has a title (except for final nodes)
    if (skill.status === "available" && !isLastNodeOfLevel && !isFinalNodeByPosition) {
      const nodesSortedByY = skillsInLevel.sort((a, b) => a.y - b.y);
      const currentNodeIndex = nodesSortedByY.findIndex(s => s.id === skill.id);
      const nextNode = nodesSortedByY[currentNodeIndex + 1];
      
      if (nextNode) {
        const hasValidTitle = nextNode.title && 
          !nextNode.title.toLowerCase().includes("challenge") && 
          !nextNode.title.toLowerCase().includes("objective quest");
        
        if (!hasValidTitle) {
          return; // Block the action
        }
      }
    }

    const nextStatus: Record<SkillStatus, SkillStatus> = {
      "locked": "locked",
      "available": "mastered",
      "mastered": "available"
    };

    const newStatus = nextStatus[skill.status];

    // Validate unconfirm action: mastered → available
    // A mastered node can only be unconfirmed if the next node is "available" (not yet confirmed)
    if (skill.status === "mastered" && newStatus === "available") {
      console.log('[unconfirm-check] skill.level:', skill.level);
      console.log('[unconfirm-check] area.unlockedLevel:', area.unlockedLevel);
      console.log('[unconfirm-check] isFinalNodeByPosition:', isFinalNodeByPosition);
      console.log('[unconfirm-check] skill.status:', skill.status);
      console.log('[unconfirm-check] newStatus:', newStatus);
      console.log('[unconfirm-check] condition:', skill.level === area.unlockedLevel - 1);
      
      const currentNodeIndex = nodesSortedByPosition.findIndex(s => s.id === skill.id);
      const nextNode = nodesSortedByPosition[currentNodeIndex + 1];

      // Check if the next node has been mastered (progression beyond this node)
      if (nextNode && nextNode.status === "mastered") {
        console.log(`[toggleSkillStatus] Cannot unconfirm - next node is already mastered`);
        return; // Block unconfirm - the chain has already progressed
      }

      // Special case: Allow unconfirming final node of level immediately before active level
      // This will close the active level and reset it to staged state
      const isFinalNodeOfPreviousLevel = isFinalNodeByPosition && skill.level === area.unlockedLevel - 1;

      // For non-final nodes: check that next node exists and is available
      // For final nodes: skip the next-node check (no next node in same level)
      if (!isFinalNodeByPosition && (!nextNode || (nextNode.status !== "available"))) {
        console.log(`[toggleSkillStatus] Cannot unconfirm - next node is not available`);
        return; // Block unconfirm - unexpected state
      }
    }
    
    // Determine if the star is active: only when endOfAreaLevel equals this level
    // isFinalNode: 1 is just an identifier (always on Node 6), not the control
    const isStarActive = area.endOfAreaLevel === skill.level;
    // Only the true final node (by current position) may open/close the next level.
    const canOpenNewLevels = isFinalNodeByPosition && !isStarActive;
    const isOpeningNewLevel = canOpenNewLevels && newStatus === "mastered";
    const isClosingLevel = canOpenNewLevels && skill.status === "mastered" && newStatus === "available";
    // This is the regular "confirm a node" path that shows the "Quest updated!" pop-up --
    // the server auto-unlocks the next node in the same PATCH, but that unlock must stay
    // hidden client-side until the pop-up disappears (see unlockGateOpen).
    const deferAutoUnlock = newStatus === "mastered" && !isFinalNodeByPosition && !isOpeningNewLevel;
    // For isOpeningNewLevel only: resolves once the new level (and the following locked one)
    // have been generated server-side -- reassigned below, once that fetch chain is kicked off.
    // The new level's nodes aren't revealed to the client until BOTH this resolves AND the
    // "¡Subiste de nivel!" banner has disappeared (see its onHide callback further below).
    let newLevelGenerationDone: Promise<void> = Promise.resolve();
    // Claim the busy-gate AND the popup chain synchronously, right now -- before the PATCH
    // round-trip -- so this area/quest progress pop-up is guaranteed to always play FIRST.
    // Anything else triggered by this same click (e.g. the staged xp/fuerza/poder/aprendizaje
    // reward sequence in SkillNode.tsx's runConfirmSequence, which now also opens its own chain
    // synchronously, and "Quest updated!"/today-progress, which wait on hasPendingPopupChain())
    // sees busy > 0 and/or the chain open immediately, and waits its turn instead of racing
    // ahead -- closing the small timing gap that used to exist between this placeholder claim
    // expiring and whichever pop-up fires next actually marking itself busy. The real
    // showAreaXpPopup call below re-marks busy for its own real POPUP_VISIBLE_MS once it
    // actually fires, and closes this same chain right after (see finally below).
    if (deferAutoUnlock || isOpeningNewLevel) {
      markPopupActive(2000);
      beginPopupChain();
    }
    if (isOpeningNewLevel) {
      pendingFinalConfirmIds.current.add(skillId);
    }

    try {
      const response = await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      // El server rechaza confirmar/desconfirmar fuera de orden (ver PATCH /api/skills/:id).
      if (!response.ok) throw new Error(`Skill status update rejected: ${response.status}`);

      const updatedLevelSkills = await response.json();

      // isStarActive is level-wide (endOfAreaLevel only tracks a level number), so it's
      // true for every node in a starred level -- gate on isFinalNodeByPosition too, or
      // mastering any earlier node in that level would prematurely archive the area.
      if (isStarActive && isFinalNodeByPosition && newStatus === "mastered") {
        await markAreaSkillsCompleted(areaId);
        triggerQuestCompletedCelebration(area.name, "area");
        // Archive area after the celebration delay so it has time to play out
        setTimeout(async () => {
          await archiveArea(areaId);
          await refreshAllAreas();
        }, questCompletionArchiveDelayMs);
      } else if (deferAutoUnlock || isOpeningNewLevel) {
        // Close the unlock gate: the next node (already auto-unlocked server-side in
        // updatedLevelSkills) must not become visible/available until the "Quest updated!"
        // pop-up has shown and disappeared -- see triggerQuestUpdated. (For isOpeningNewLevel
        // there's no "Quest updated!" and no next node in THIS level either -- see below -- but
        // the gate still gets reopened once "¡Subiste de nivel!" hides, for symmetry.)
        setUnlockGateOpen(false);

        // Trigger area XP popup before quest popup/level-up banner -- once busy clears (NOT
        // once the popup chain clears too -- that chain is the one WE just opened above,
        // checking it here would deadlock waiting on ourselves). Closes that same chain right
        // as this pop-up fires, handing off cleanly into SkillNode.tsx's own reward chain (if
        // any) with no gap where nothing is marked busy/pending. Also runs for
        // isOpeningNewLevel -- the final node of a level still fills that level's own progress
        // bar to 100%, and this pop-up must show before the "¡Subiste de nivel!" banner below.
        runAfterBusyClears(() => {
          try {
            const totalInLevel = countSkillsInLevel(area.skills, area.unlockedLevel);
            const masteredBeforeInLevel = countMasteredSkillsInLevel(area.skills, area.unlockedLevel);
            const progressBeforePct = calculateLevelProgressPercentage(masteredBeforeInLevel, totalInLevel);
            const progressAfterPct = calculateLevelProgressPercentage(masteredBeforeInLevel + 1, totalInLevel);
            showAreaXpPopup?.({
              areaOrProjectId: areaId,
              scopeName: area.name,
              areaColor: area.color,
              progressBeforePct,
              progressAfterPct,
              bonusXp: 1,
              level: area.unlockedLevel,
              totalInLevel,
            });
          } catch (e) {
            // ignore
          } finally {
            endPopupChain();
          }
        });

        if (isOpeningNewLevel) {
          // No "Quest updated!" for the final node of a level -- it goes straight from the
          // área pop-up above to "¡Subiste de nivel!", which is the true last pop-up shown for
          // this confirm.
          setTimeout(() => {
            runAfterPopupsClear(() => triggerQuestCelebration(
              (area.milestoneLevels || []).includes(skill.level) ? "¡Cumbre alcanzada!" : "¡Subiste de nivel!",
              // onShow: flip the confirmed node to "mastered" locally right as the banner
              // appears, in sync with it -- this is what makes every node in the level turn
              // orange (isLevelCompleted) at that exact moment instead of earlier. Also lifts
              // the re-tap guard now that the node genuinely looks confirmed.
              () => {
                setAreas(prev => prev.map(a => a.id !== areaId ? a : {
                  ...a,
                  skills: a.skills.map(s => s.id === skillId ? { ...s, status: "mastered" as SkillStatus } : s),
                }));
                pendingFinalConfirmIds.current.delete(skillId);
              },
              // onHide: reopen the gate (nothing in THIS level depends on it anymore, but
              // leaving it closed would wrongly hold up some other area/quest's unlock), and
              // reveal the new level's own nodes only once BOTH the banner has disappeared AND
              // the server-side generation has actually finished -- this refresh also picks up
              // the XP delta that addAreaXp above skipped.
              () => {
                setUnlockGateOpen(true);
                void newLevelGenerationDone.then(() => refreshAllAreas());
              },
            ));
          }, areaQuestUpdatedDelayMs);
        } else {
          scheduleQuestUpdated(
            areaQuestUpdatedDelayMs,
            // onHide: pick up the XP delta that addAreaXp above deliberately skipped
            // refreshing immediately, now that it's safe (the next node is revealed by this
            // same pop-up disappearing, via the auto-unlock effect watching unlockGateOpen --
            // this refresh is only about the area/quest's own XP total catching up).
            () => { void refreshAllAreas(); },
          );
        }
      }

      if (newStatus === "mastered") {
        // Skip the immediate refresh for deferAutoUnlock/isOpeningNewLevel -- those already
        // have their own refresh scheduled for the right moment (unlockGateOpen reopening /
        // the "¡Subiste de nivel!" banner hiding), which will pick up this XP delta too. An
        // immediate refresh here would reveal the next node (or new level) way too early.
        void addAreaXp(areaId, false, 1, deferAutoUnlock || isOpeningNewLevel);
        assignTodayTaskSlotForConfirmedNode(skillId, skill.plannedDate);
      } else if (skill.status === "mastered" && newStatus === "available") {
        void addAreaXp(areaId, false, -1);
      }

      // Update skills for this level with the server response
      // This includes the auto-unlocked next node -- except when deferAutoUnlock is set,
      // in which case only the confirmed node itself is applied now; the rest (the
      // already-unlocked next node) is picked up later by the auto-unlock effect once
      // unlockGateOpen reopens (see finishQuestUpdated).
      if (Array.isArray(updatedLevelSkills) && !isOpeningNewLevel) {
        setAreas(prev => prev.map(a => {
          if (a.id !== areaId) return a;
          return {
            ...a,
            skills: a.skills.map(s => {
              if (deferAutoUnlock && s.id !== skillId) return s;
              const updated = updatedLevelSkills.find(u => u.id === s.id);
              return updated || s;
            })
          };
        }));
      }

      // Handle level unlocking -- reveal is deferred until the "¡Subiste de nivel!" banner
      // disappears, not applied atomically here (see below).
      if (isOpeningNewLevel) {
        const newUnlockedLevel = skill.level + 1;

        // The "¡Subiste de nivel!" banner itself is triggered above, chained right after
        // "Quest updated!" (see the deferAutoUnlock || isOpeningNewLevel branch) -- so it's
        // always the very last pop-up shown for this confirm.

        // Generate new level in the background. Deliberately does NOT call refreshAllAreas()
        // itself anymore -- the new level's nodes must not become visible until the "¡Subiste
        // de nivel!" banner disappears (its onHide callback above awaits this same promise and
        // does that revealing). This endpoint is idempotent, so it's safe to call even if nodes
        // exist.
        newLevelGenerationDone = fetch(`/api/areas/${areaId}/generate-level`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: newUnlockedLevel }),
        }).then(response => {
          if (!response.ok) {
            console.error("Failed to generate new level");
            return;
          }

          return response.json().then(({ updatedArea, createdSkills }) => {
            // Immediately create the next future level AFTER receiving updated nextLevelToAssign
            // This maintains the 3 locked levels ahead of the newly visible level
            const nextFutureLevel = updatedArea.nextLevelToAssign;

            // Check if the future level already exists in area skills
            const futureLeveSkills = area.skills.filter(s => s.level === nextFutureLevel);

            console.log('[reconfirm] nextFutureLevel:', nextFutureLevel);
            console.log('[reconfirm] futureLeveSkills.length:', futureLeveSkills?.length);
            console.log('[reconfirm] skipping generation:', futureLeveSkills?.length > 0);

            if (futureLeveSkills.length > 0) {
              // Future level already exists, skip generation
              console.log(`[toggleSkillStatus] Future level ${nextFutureLevel} already exists, skipping generation`);
            } else {
              // Future level doesn't exist, create it
              console.log(`[toggleSkillStatus] Creating future level ${nextFutureLevel} after unlocking level ${newUnlockedLevel}`);
              fetch(`/api/areas/${areaId}/generate-level`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ level: nextFutureLevel }),
              }).then(futureResponse => {
                if (!futureResponse.ok) {
                  console.warn(`[toggleSkillStatus] Note: Could not create future level ${nextFutureLevel}, will be created on demand`);
                } else {
                  console.log(`[toggleSkillStatus] ✓ Future level ${nextFutureLevel} created`);
                }
              }).catch(error => {
                console.warn(`[toggleSkillStatus] Error creating future level ${nextFutureLevel}:`, error);
              });
            }

            console.log("[toggleSkillStatus] Level generation complete, will refresh once the level-up banner hides...");
          });
        }).catch(error => {
          console.error("Error generating new level:", error);
        });
      } else if (isClosingLevel) {
        const revertedLevel = skill.level;
        
        // Update state immediately
        setAreas(prev => prev.map(a => {
          if (a.id !== areaId) return a;
          return {
            ...a,
            unlockedLevel: revertedLevel,
            nextLevelToAssign: revertedLevel,
            skills: a.skills.map(s => {
              if (s.id === skillId) return { ...s, status: newStatus };
              if (s.level > revertedLevel) return { ...s, status: "locked" as SkillStatus };
              return s;
            })
          };
        }));
        
        // Send updates to server without blocking
        const higherLevelSkills = area.skills.filter(s => s.level > revertedLevel);
        
        fetch(`/api/areas/${areaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            unlockedLevel: revertedLevel,
            nextLevelToAssign: revertedLevel
          }),
        }).catch(error => {
          console.error("Error closing level:", error);
        });
        
        // Lock higher level skills in parallel without blocking
        higherLevelSkills.forEach(s => {
          fetch(`/api/skills/${s.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "locked" }),
          }).catch(error => {
            console.error(`Error locking skill ${s.id}:`, error);
          });
        });
      } else if (isFinalNodeByPosition && skill.status === "mastered" && newStatus === "available") {
        // NEW RULE 2: Unconfirming the final node of a completed level closes the next level
        // If this is a final node being unconfirmed, hide the next level and reset its skills
        console.log(`[toggleSkillStatus] Final node unconfirmed - closing next level`);
        
        const nextLevelToClose = skill.level + 1;
        
        // Update state immediately: close next level and reset its skills
        setAreas(prev => prev.map(a => {
          if (a.id !== areaId) return a;
          return {
            ...a,
            unlockedLevel: skill.level,
            nextLevelToAssign: skill.level,
            skills: a.skills.map(s => {
              if (s.id === skillId) return { ...s, status: newStatus };
              // Reset next level skills to initial state
              if (s.level === nextLevelToClose) {
                if (s.levelPosition === 1) {
                  return { ...s, status: "mastered" as SkillStatus };
                } else if (s.levelPosition === 2) {
                  return { ...s, status: "available" as SkillStatus };
                } else {
                  return { ...s, status: "locked" as SkillStatus };
                }
              }
              return s;
            })
          };
        }));
        
        // Send updates to server without blocking
        fetch(`/api/areas/${areaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            unlockedLevel: skill.level,
            nextLevelToAssign: skill.level
          }),
        }).catch(error => {
          console.error("Error closing next level:", error);
        });
        
        // Reset skills of the next level on server
        const nextLevelSkills = area.skills.filter(s => s.level === nextLevelToClose);
        nextLevelSkills.forEach(s => {
          let newStatus: SkillStatus = "locked";
          if (s.levelPosition === 1) {
            newStatus = "mastered";
          } else if (s.levelPosition === 2) {
            newStatus = "available";
          }
          fetch(`/api/skills/${s.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            // Reseteo del nivel entero: el server no le aplica la regla de orden nodo por nodo.
            body: JSON.stringify({ status: newStatus, fromLevelReset: true }),
          }).catch(error => {
            console.error(`Error resetting skill ${s.id}:`, error);
          });
        });
      } else if (isFinalNodeByPosition && skill.levelPosition === 6 && skill.level === area.unlockedLevel - 1 && skill.status === "mastered" && newStatus === "available") {
        // NEW RULE: Unconfirming final node of level immediately before active level
        // Hide the current active level and reset it to staged state
        console.log(`[toggleSkillStatus] Final node of previous level unconfirmed - hiding current active level`);
        
        const levelToHide = area.unlockedLevel;
        const nextLevelToAssignValue = area.nextLevelToAssign; // Preserve current value
        
        console.log('[unconfirm] area.nextLevelToAssign before setAreas:', area.nextLevelToAssign);
        console.log('[unconfirm] preservedNextLevelToAssign:', nextLevelToAssignValue);
        
        // Update state immediately: hide next level and reset its skills to staged state
        setAreas(prev => prev.map(a => {
          if (a.id !== areaId) return a;
          return {
            ...a,
            unlockedLevel: skill.level,
            nextLevelToAssign: nextLevelToAssignValue, // Explicitly preserve
            skills: a.skills.map(s => {
              if (s.id === skillId) return { ...s, status: newStatus };
              // Reset now-hidden level skills to initial staged state
              if (s.level === levelToHide) {
                if (s.levelPosition === 1) {
                  return { ...s, status: "mastered" as SkillStatus };
                } else if (s.levelPosition === 2) {
                  return { ...s, status: "available" as SkillStatus };
                } else {
                  return { ...s, status: "locked" as SkillStatus };
                }
              }
              return s;
            })
          };
        }));
        
        // Send updates to server and process response
        console.log('[unconfirm] Sending PATCH with:', { unlockedLevel: skill.level, nextLevelToAssign: area.nextLevelToAssign });
        fetch(`/api/areas/${areaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            unlockedLevel: skill.level,
            nextLevelToAssign: area.nextLevelToAssign
          }),
        }).then(response => {
          if (!response.ok) {
            console.error("Error updating area on server");
            return;
          }
          // Response processed and state updated via the immediate setAreas() call above
          console.log("[toggleSkillStatus] Area unlockedLevel updated on server");
        }).catch(error => {
          console.error("Error unlocking previous level:", error);
        });
        
        // Reset skills of the now-hidden level on server
        const levelToHideSkills = area.skills.filter(s => s.level === levelToHide);
        levelToHideSkills.forEach(s => {
          let resetStatus: SkillStatus = "locked";
          if (s.levelPosition === 1) {
            resetStatus = "mastered";
          } else if (s.levelPosition === 2) {
            resetStatus = "available";
          }
          fetch(`/api/skills/${s.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            // Reseteo del nivel entero: el server no le aplica la regla de orden nodo por nodo.
            body: JSON.stringify({ status: resetStatus, fromLevelReset: true }),
          }).catch(error => {
            console.error(`Error resetting skill ${s.id}:`, error);
          });
        });
      }
    } catch (error) {
      console.error("Error toggling skill status:", error);
      // The PATCH (or something before the area-pop-up branch) failed, so the chain opened
      // above never got a chance to reach the runAfterBusyClears callback that would've closed
      // it -- close it here instead, or it'd stay stuck open forever, silently blocking "Quest
      // updated!"/today-progress for every confirm from then on.
      if (deferAutoUnlock || isOpeningNewLevel) {
        endPopupChain();
      }
      pendingFinalConfirmIds.current.delete(skillId);
    }
  };

  const toggleProjectSkillStatus = async (projectId: string, skillId: string) => {
    // Guard: see matching comment on pendingFinalConfirmIds/toggleSkillStatus above.
    if (pendingFinalConfirmIds.current.has(skillId)) {
      console.log('[toggleProjectSkillStatus] Blocked - final-node confirm still finishing');
      return;
    }

    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const skill = project.skills.find(s => s.id === skillId);
    if (!skill) return;

    // First node of any level is immutable - cannot be toggled
    if (skill.levelPosition === 1) {
      return;
    }

    const skillsInLevel = project.skills.filter(s => s.level === skill.level);
    const maxLevelPosition = Math.max(...skillsInLevel.map(s => s.levelPosition ?? 0));
    const isLastNodeOfLevel = skill.levelPosition === maxLevelPosition;
    const nodesSortedByPosition = [...skillsInLevel].sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0));
    const currentNodeIndexByPosition = nodesSortedByPosition.findIndex(s => s.id === skill.id);
    const predecessorByPosition = currentNodeIndexByPosition > 0 ? nodesSortedByPosition[currentNodeIndexByPosition - 1] : null;

    // Final node is always the current last node by position (see toggleSkillStatus for
    // why OR-ing with the stored isFinalNode flag caused non-final confirms to open a level).
    const isFinalNodeByPosition = isLastNodeOfLevel;

    // Confirmation gate: predecessor in levelPosition chain must be mastered
    if (skill.status === "available" && predecessorByPosition && predecessorByPosition.status !== "mastered") {
      return;
    }

    // Check if next node has a title (except for final nodes)
    if (skill.status === "available" && !isLastNodeOfLevel && !isFinalNodeByPosition) {
      const currentNodeIndex = nodesSortedByPosition.findIndex(s => s.id === skill.id);
      const nextNode = nodesSortedByPosition[currentNodeIndex + 1];
      
      if (nextNode) {
        const hasValidTitle = nextNode.title && 
          !nextNode.title.toLowerCase().includes("challenge") && 
          !nextNode.title.toLowerCase().includes("objective quest");
        
        if (!hasValidTitle) {
          return; // Block the action
        }
      }
    }

    const nextStatus: Record<SkillStatus, SkillStatus> = {
      "locked": "locked",
      "available": "mastered",
      "mastered": "available"
    };

    const newStatus = nextStatus[skill.status];

    // Validate unconfirm action: mastered → available
    // A mastered node can only be unconfirmed if the next node is "available" (not yet
    // confirmed) -- mirrors the same guard in toggleSkillStatus (areas). Without this, a
    // node could be unconfirmed even while the node after it is already mastered, leaving
    // an "available" node stranded between two confirmed nodes.
    if (skill.status === "mastered" && newStatus === "available") {
      const currentNodeIndex = nodesSortedByPosition.findIndex(s => s.id === skill.id);
      const nextNode = nodesSortedByPosition[currentNodeIndex + 1];

      // Check if the next node has been mastered (progression beyond this node)
      if (nextNode && nextNode.status === "mastered") {
        console.log(`[toggleProjectSkillStatus] Cannot unconfirm - next node is already mastered`);
        return; // Block unconfirm - the chain has already progressed
      }

      // For non-final nodes: check that next node exists and is available
      // For final nodes: skip the next-node check (no next node in same level)
      if (!isFinalNodeByPosition && (!nextNode || (nextNode.status !== "available"))) {
        console.log(`[toggleProjectSkillStatus] Cannot unconfirm - next node is not available`);
        return; // Block unconfirm - unexpected state
      }
    }

    // Check if star is active (endOfAreaLevel is set to this level)
    const isStarActive = project.endOfAreaLevel === skill.level;

    // Only the true final node (by current position) may open/close the next level.
    const canOpenNewLevels = isFinalNodeByPosition && !isStarActive;
    const isOpeningNewLevel = canOpenNewLevels && newStatus === "mastered";
    const isClosingLevel = canOpenNewLevels && skill.status === "mastered" && newStatus === "available";
    // This is the regular "confirm a node" path that shows the "Quest updated!" pop-up --
    // the next node's auto-unlock (handled by the generic auto-unlock effect below) must
    // stay gated until the pop-up disappears (see unlockGateOpen).
    const deferAutoUnlock = newStatus === "mastered" && !isFinalNodeByPosition && !isOpeningNewLevel;
    // See matching comment in toggleSkillStatus above.
    let newLevelGenerationDone: Promise<void> = Promise.resolve();
    // Claim the busy-gate and the popup chain synchronously -- see matching comment in
    // toggleSkillStatus above.
    if (deferAutoUnlock || isOpeningNewLevel) {
      markPopupActive(2000);
      beginPopupChain();
    }
    if (isOpeningNewLevel) {
      pendingFinalConfirmIds.current.add(skillId);
    }

    try {
      const response = await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      // El server rechaza confirmar/desconfirmar fuera de orden (ver PATCH /api/skills/:id).
      if (!response.ok) throw new Error(`Skill status update rejected: ${response.status}`);

      // Only archive if star is active AND this is the actual final node -- isStarActive
      // alone is level-wide (true for every node in a starred level), so without the
      // isFinalNodeByPosition check, mastering any earlier node would prematurely archive.
      if (isStarActive && isFinalNodeByPosition && newStatus === "mastered") {
        await markProjectSkillsCompleted(projectId);
        triggerQuestCompletedCelebration(project.name, "project");
        // Archive project after the celebration delay so it has time to play out
        setTimeout(async () => {
          await archiveProject(projectId);
          await refreshAllAreas();
        }, questCompletionArchiveDelayMs);
      } else if (deferAutoUnlock || isOpeningNewLevel) {
        // Close the unlock gate before the next node is allowed to appear available.
        setUnlockGateOpen(false);

        // Trigger quest XP popup before quest updated banner -- once busy clears (see matching
        // comment in toggleSkillStatus above about why this checks busy only, not the chain).
        // Also runs for isOpeningNewLevel -- see matching comment in toggleSkillStatus above.
        runAfterBusyClears(() => {
          try {
            const totalInLevel = countSkillsInLevel(project.skills, project.unlockedLevel);
            const masteredBeforeInLevel = countMasteredSkillsInLevel(project.skills, project.unlockedLevel);
            const progressBeforePct = calculateLevelProgressPercentage(masteredBeforeInLevel, totalInLevel);
            const progressAfterPct = calculateLevelProgressPercentage(masteredBeforeInLevel + 1, totalInLevel);
            showAreaXpPopup?.({
              areaOrProjectId: projectId,
              scopeName: project.name,
              areaColor: (project as any).color || "#fbbf24",
              progressBeforePct,
              progressAfterPct,
              bonusXp: 1,
              level: project.unlockedLevel,
              totalInLevel,
            });
          } catch (e) {
            // ignore
          } finally {
            endPopupChain();
          }
        });

        if (isOpeningNewLevel) {
          // No "Quest updated!" for the final node -- see matching comment in
          // toggleSkillStatus above.
          setTimeout(() => {
            runAfterPopupsClear(() => triggerQuestCelebration(
              (project.milestoneLevels || []).includes(skill.level) ? "¡Cumbre alcanzada!" : "¡Subiste de nivel!",
              () => {
                setProjects(prev => prev.map(p => p.id !== projectId ? p : {
                  ...p,
                  skills: p.skills.map(s => s.id === skillId ? { ...s, status: "mastered" as SkillStatus } : s),
                }));
                pendingFinalConfirmIds.current.delete(skillId);
              },
              () => {
                setUnlockGateOpen(true);
                void newLevelGenerationDone.then(() => refreshAllProjects());
              },
            ));
          }, areaQuestUpdatedDelayMs);
        } else {
          scheduleQuestUpdated(areaQuestUpdatedDelayMs, () => { void refreshAllProjects(); });
        }
      }

      if (newStatus === "mastered") {
        // See matching comment in toggleSkillStatus above.
        void addAreaXp(projectId, true, 1, deferAutoUnlock || isOpeningNewLevel);
        assignTodayTaskSlotForConfirmedNode(skillId, skill.plannedDate);
      } else if (skill.status === "mastered" && newStatus === "available") {
        void addAreaXp(projectId, true, -1);
      }

      if (isOpeningNewLevel) {
        const newUnlockedLevel = skill.level + 1;

        // Unlike before, this no longer updates state immediately -- the confirmed node's own
        // status flip happens in sync with the "¡Subiste de nivel!" banner appearing (its
        // onShow callback above), and unlockedLevel/nextLevelToAssign/the new level's skills
        // only get pulled in via refreshAllProjects() once that banner disappears (onHide
        // above), once this generation is done.

        // Generate new level in the background without blocking
        newLevelGenerationDone = fetch(`/api/projects/${projectId}/generate-level`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: newUnlockedLevel }),
        }).then(response => {
          if (!response.ok) {
            console.error("Failed to generate new level");
            return;
          }

          // Also create the next future level (newUnlockedLevel + 3) in the background
          // This maintains the 3 locked levels ahead of the newly visible level
          const nextFutureLevel = newUnlockedLevel + 3;
          console.log(`[toggleProjectSkillStatus] Creating future level ${nextFutureLevel} after unlocking level ${newUnlockedLevel}`);
          fetch(`/api/projects/${projectId}/generate-level`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ level: nextFutureLevel }),
          }).then(futureResponse => {
            if (!futureResponse.ok) {
              console.warn(`[toggleProjectSkillStatus] Note: Could not create future level ${nextFutureLevel}, will be created on demand`);
            } else {
              console.log(`[toggleProjectSkillStatus] ✓ Future level ${nextFutureLevel} created`);
            }
          }).catch(error => {
            console.warn(`[toggleProjectSkillStatus] Error creating future level ${nextFutureLevel}:`, error);
          });

          console.log("[toggleProjectSkillStatus] Level generation complete, will refresh once the level-up banner hides...");
        }).catch(error => {
          console.error("Error generating new level:", error);
        });
      } else if (isClosingLevel) {
        const revertedLevel = skill.level;
        
        // Update state immediately
        setProjects(prev => prev.map(p => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            unlockedLevel: revertedLevel,
            nextLevelToAssign: revertedLevel,
            skills: p.skills.map(s => {
              if (s.id === skillId) return { ...s, status: newStatus };
              if (s.level > revertedLevel) return { ...s, status: "locked" as SkillStatus };
              return s;
            })
          };
        }));
        
        // Send updates to server without blocking
        const higherLevelSkills = project.skills.filter(s => s.level > revertedLevel);
        
        fetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            unlockedLevel: revertedLevel,
            nextLevelToAssign: revertedLevel
          }),
        }).catch(error => {
          console.error("Error closing level:", error);
        });
        
        // Lock higher level skills in parallel without blocking
        higherLevelSkills.forEach(s => {
          fetch(`/api/skills/${s.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "locked" }),
          }).catch(error => {
            console.error(`Error locking skill ${s.id}:`, error);
          });
        });
      } else {
        setProjects(prev => prev.map(p => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            skills: p.skills.map(s => 
              s.id === skillId ? { ...s, status: newStatus } : s
            )
          };
        }));
      }
    } catch (error) {
      console.error("Error toggling project skill status:", error);
      // See matching comment in toggleSkillStatus's catch above.
      if (deferAutoUnlock || isOpeningNewLevel) {
        endPopupChain();
      }
      pendingFinalConfirmIds.current.delete(skillId);
    }
  };

  const toggleLock = async (areaId: string, skillId: string) => {
    const area = areas.find(a => a.id === areaId);
    if (!area) return;
    
    const skill = area.skills.find(s => s.id === skillId);
    if (!skill) return;

    const isLocked = skill.status === "locked";
    const newStatus = isLocked ? "available" : "locked";
    const newManualLock = isLocked ? 0 : 1;

    try {
      await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          status: newStatus,
          manualLock: newManualLock
        }),
      });

      setAreas(prev => prev.map(area => {
        if (area.id !== areaId) return area;
        return {
          ...area,
          skills: area.skills.map(skill => 
            skill.id === skillId 
              ? { ...skill, status: newStatus, manualLock: newManualLock } 
              : skill
          )
        };
      }));
    } catch (error) {
      console.error("Error toggling lock:", error);
    }
  };

  const deleteSkill = async (areaId: string, skillId: string) => {
    const area = areas.find(a => a.id === areaId);
    if (!area) return;

    const skillToDelete = area.skills.find(s => s.id === skillId);
    if (!skillToDelete) return;

    // Check if we're deleting a final node - need to mark the previous one as final.
    // Computed from actual position (is any other node in this level below it?), not the
    // stored isFinalNode flag: that flag is only reassigned by the add/move/delete paths and
    // can go stale (same rationale as isFinalNodeByPosition in toggleSkillStatus) -- a stale
    // flag here meant deleting the true last node of a level silently skipped the
    // level-up cascade below (progress bar, "¡Subiste de nivel!" popup, next level unlock).
    const levelSkills = area.skills.filter(s => s.level === skillToDelete.level);
    const wasIsFinalNode = !levelSkills.some(s => s.id !== skillId && s.y > skillToDelete.y);
    let newFinalNodeId: string | null = null;

    if (wasIsFinalNode) {
      const sameLevelSkills = levelSkills
        .filter(s => s.id !== skillId)
        .sort((a, b) => a.y - b.y);
      if (sameLevelSkills.length > 0) {
        newFinalNodeId = sameLevelSkills[sameLevelSkills.length - 1].id;
      }
    }

    try {
      // Delete the skill
      const deleteResponse = await fetch(`/api/skills/${skillId}`, { method: "DELETE" });
      if (!deleteResponse.ok) {
        throw new Error(`Error al eliminar skill: ${deleteResponse.status}`);
      }

      // Dependents are rewired server-side by the DELETE endpoint (against current DB state).

      // levelPosition, y and the final-node flag are NOT patched from here: the DELETE
      // endpoint already renumbers the level (consolidateLevelPositions), recalculates every
      // y in the area (recalculateYCoordinates) and reassigns the final node. Shifting again
      // from this client snapshot used to stack on top of that - and when two nodes were
      // deleted back-to-back before state refreshed, the second delete patched stale y /
      // levelPosition values, leaving a duplicated gap (and repeated positions) in the tree.
      setAreas(prev => prev.map(a => a.id !== areaId ? a : { ...a, skills: a.skills.filter(s => s.id !== skillId) }));
      await refreshAllAreas();

      // If the node that just inherited final-node status was already mastered, the level
      // was effectively already completed - it just never got the "confirm final node" pass
      // because the deleted node was in the way. Retroactively run that same cascade (open
      // next level / archive area) instead of leaving the level stuck without a next level.
      // Guarded to the currently active level so deleting a stale final node from an
      // already-progressed level doesn't re-fire level generation.
      if (newFinalNodeId) {
        const newFinalNode = area.skills.find(s => s.id === newFinalNodeId);
        const completedLevel = skillToDelete.level;

        if (newFinalNode && newFinalNode.status === "mastered" && completedLevel === area.unlockedLevel) {
          const isStarActive = area.endOfAreaLevel === completedLevel;

          if (isStarActive) {
            await markAreaSkillsCompleted(areaId);
            triggerQuestCompletedCelebration(area.name, "area");
            setTimeout(async () => {
              await archiveArea(areaId);
              await refreshAllAreas();
            }, questCompletionArchiveDelayMs);
          } else {
            const newUnlockedLevel = completedLevel + 1;

            setTimeout(() => triggerLevelUpBanner(), areaLevelUpDelayMs);

            fetch(`/api/areas/${areaId}/generate-level`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ level: newUnlockedLevel }),
            }).then(response => {
              if (!response.ok) {
                console.error("Failed to generate new level");
                return;
              }
              return response.json().then(({ updatedArea }) => {
                const nextFutureLevel = updatedArea.nextLevelToAssign;
                const futureLevelSkills = area.skills.filter(s => s.level === nextFutureLevel);

                if (futureLevelSkills.length === 0) {
                  fetch(`/api/areas/${areaId}/generate-level`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ level: nextFutureLevel }),
                  }).catch(error => {
                    console.warn(`Error creating future level ${nextFutureLevel}:`, error);
                  });
                }

                return refreshAllAreas();
              });
            }).catch(error => {
              console.error("Error generating new level after deletion:", error);
            });
          }
        }
      }
    } catch (error) {
      console.error("Error deleting skill:", error);
      alert(`Error al eliminar skill: ${error instanceof Error ? error.message : "Error desconocido"}`);
    }
  };

  const addSkill = async (areaId: string, newSkillData: Omit<Skill, "id">) => {
    try {
      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newSkillData),
      });
      const newSkill = await response.json();

      setAreas(prev => prev.map(area => {
        if (area.id !== areaId) return area;
        return {
          ...area,
          skills: [...area.skills, newSkill]
        };
      }));
    } catch (error) {
      console.error("Error adding skill:", error);
    }
  };

  const updateSkill = async (areaId: string, skillId: string, updates: { title?: string; description?: string; feedback?: string; experiencePoints?: number; plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; reflectionPrompt?: string; reflectionEntries?: { date: string; time?: string; text: string }[]; isReflection?: 0 | 1; isSideQuest?: 0 | 1 }) => {
    console.log('[updateSkill] Called with skillId:', skillId, 'areaId:', areaId, 'updates:', updates);
    try {
      const response = await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      console.log('[updateSkill] Response status:', response.status);

      const data = await response.json();
      console.log('[updateSkill] Response data:', data);

      setAreas(prev => prev.map(area => {
        if (area.id !== areaId) return area;
        return {
          ...area,
          skills: area.skills.map(skill => 
            skill.id === skillId ? { ...skill, ...updates } : skill
          )
        };
      }));
    } catch (error) {
      console.error("Error updating skill:", error);
    }
  };

  // Renamed: now uses updateSkill instead
  const moveSkill = async (areaId: string, skillId: string, direction: "up" | "down") => {
    const area = areas.find(a => a.id === areaId);
    if (!area) return;

    const skill = area.skills.find(s => s.id === skillId);
    if (!skill) return;

    const sameLevelSkills = [...area.skills]
      .filter(s => s.level === skill.level)
      .sort((a, b) => a.y - b.y);
    
    const currentIndex = sameLevelSkills.findIndex(s => s.id === skillId);
    
    let neighborIndex: number;
    if (direction === "up") {
      neighborIndex = currentIndex - 1;
    } else {
      neighborIndex = currentIndex + 1;
    }

    if (neighborIndex < 0 || neighborIndex >= sameLevelSkills.length) return;

    const neighbor = sameLevelSkills[neighborIndex];
    const currentY = skill.y;
    const neighborY = neighbor.y;

    const isCurrentFinal = skill.isFinalNode === 1;
    const isNeighborFinal = neighbor.isFinalNode === 1;

    let swapFinalNode = false;
    if (isCurrentFinal || isNeighborFinal) {
      swapFinalNode = true;
    }

    const currentDeps = skill.dependencies;
    const neighborDeps = neighbor.dependencies;

    // levelPosition and status must swap along with y: levelPosition drives both the
    // "unlock the next node" and confirmation-gate predecessor logic on the server, so
    // whichever node ends up in the earlier slot must also become the "available" one
    // (and the other "locked"), or the chain would desync from what's visually shown.
    const currentLevelPosition = skill.levelPosition;
    const neighborLevelPosition = neighbor.levelPosition;
    const currentStatus = skill.status;
    const neighborStatus = neighbor.status;

    try {
      const updates: Promise<Response>[] = [
        fetch(`/api/skills/${skillId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            y: neighborY,
            levelPosition: neighborLevelPosition,
            status: neighborStatus,
            dependencies: neighborDeps,
            fromReorder: true,
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 1 } : {})
          }),
        }),
        fetch(`/api/skills/${neighbor.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            y: currentY,
            levelPosition: currentLevelPosition,
            status: currentStatus,
            dependencies: currentDeps,
            fromReorder: true,
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 1 } : {})
          }),
        })
      ];

      await Promise.all(updates);

      setAreas(prev => prev.map(area => {
        if (area.id !== areaId) return area;
        return {
          ...area,
          skills: area.skills.map(s => {
            if (s.id === skillId) {
              return {
                ...s,
                y: neighborY,
                levelPosition: neighborLevelPosition,
                status: neighborStatus,
                dependencies: neighborDeps,
                ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 0 } : {}),
                ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 1 } : {})
              };
            }
            if (s.id === neighbor.id) {
              return {
                ...s,
                y: currentY,
                levelPosition: currentLevelPosition,
                status: currentStatus,
                dependencies: currentDeps,
                ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 0 } : {}),
                ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 1 } : {})
              };
            }
            return s;
          })
        };
      }));
    } catch (error) {
      console.error("Error moving skill:", error);
    }
  };

  const toggleProjectLock = async (projectId: string, skillId: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    
    const skill = project.skills.find(s => s.id === skillId);
    if (!skill) return;

    const isLocked = skill.status === "locked";
    const newStatus = isLocked ? "available" : "locked";
    const newManualLock = isLocked ? 0 : 1;

    try {
      await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          status: newStatus,
          manualLock: newManualLock
        }),
      });

      setProjects(prev => prev.map(project => {
        if (project.id !== projectId) return project;
        return {
          ...project,
          skills: project.skills.map(skill => 
            skill.id === skillId 
              ? { ...skill, status: newStatus, manualLock: newManualLock } 
              : skill
          )
        };
      }));
    } catch (error) {
      console.error("Error toggling project lock:", error);
    }
  };

  const deleteProjectSkill = async (projectId: string, skillId: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const skillToDelete = project.skills.find(s => s.id === skillId);
    if (!skillToDelete) return;

    // Computed from actual position, not the stored isFinalNode flag -- see matching comment
    // in deleteSkill for why the flag goes stale and silently skips the level-up cascade.
    const levelSkills = project.skills.filter(s => s.level === skillToDelete.level);
    const wasIsFinalNode = !levelSkills.some(s => s.id !== skillId && s.y > skillToDelete.y);
    let newFinalNodeId: string | null = null;

    if (wasIsFinalNode) {
      const sameLevelSkills = levelSkills
        .filter(s => s.id !== skillId)
        .sort((a, b) => a.y - b.y);
      if (sameLevelSkills.length > 0) {
        newFinalNodeId = sameLevelSkills[sameLevelSkills.length - 1].id;
      }
    }

    try {
      const deleteResponse = await fetch(`/api/skills/${skillId}`, { method: "DELETE" });
      if (!deleteResponse.ok) {
        throw new Error(`Error al eliminar skill: ${deleteResponse.status}`);
      }

      // Dependents are rewired server-side by the DELETE endpoint - see deleteSkill.

      // Positions, y and the final-node flag come from the server - see deleteSkill.
      setProjects(prev => prev.map(p => p.id !== projectId ? p : { ...p, skills: p.skills.filter(s => s.id !== skillId) }));
      await refreshAllProjects();

      // If the node that just inherited final-node status was already mastered, the level
      // was effectively already completed - see matching comment in deleteSkill. Guarded to
      // the currently active level so an already-progressed level doesn't re-fire generation.
      if (newFinalNodeId) {
        const newFinalNode = project.skills.find(s => s.id === newFinalNodeId);
        const completedLevel = skillToDelete.level;

        if (newFinalNode && newFinalNode.status === "mastered" && completedLevel === project.unlockedLevel) {
          const isStarActive = project.endOfAreaLevel === completedLevel;

          if (isStarActive) {
            await markProjectSkillsCompleted(projectId);
            triggerQuestCompletedCelebration(project.name, "project");
            setTimeout(async () => {
              await archiveProject(projectId);
              await refreshAllAreas();
            }, questCompletionArchiveDelayMs);
          } else {
            const newUnlockedLevel = completedLevel + 1;

            setProjects(prev => prev.map(p => {
              if (p.id !== projectId) return p;
              return { ...p, unlockedLevel: newUnlockedLevel, nextLevelToAssign: newUnlockedLevel };
            }));

            setTimeout(() => triggerLevelUpBanner(), areaLevelUpDelayMs);

            fetch(`/api/projects/${projectId}/generate-level`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ level: newUnlockedLevel }),
            }).then(response => {
              if (!response.ok) {
                console.error("Failed to generate new level");
                return;
              }

              const nextFutureLevel = newUnlockedLevel + 3;
              fetch(`/api/projects/${projectId}/generate-level`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ level: nextFutureLevel }),
              }).catch(error => {
                console.warn(`Error creating future level ${nextFutureLevel}:`, error);
              });

              return refreshAllProjects();
            }).catch(error => {
              console.error("Error generating new level after deletion:", error);
            });
          }
        }
      }
    } catch (error) {
      console.error("Error deleting project skill:", error);
      alert(`Error al eliminar skill del proyecto: ${error instanceof Error ? error.message : "Error desconocido"}`);
    }
  };

  const updateProjectSkill = async (projectId: string, skillId: string, updates: { title?: string; description?: string; feedback?: string; experiencePoints?: number; plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; reflectionPrompt?: string; reflectionEntries?: { date: string; time?: string; text: string }[]; isReflection?: 0 | 1; isSideQuest?: 0 | 1 }) => {
    try {
      await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      setProjects(prev => prev.map(project => {
        if (project.id !== projectId) return project;
        return {
          ...project,
          skills: project.skills.map(skill => 
            skill.id === skillId ? { ...skill, ...updates } : skill
          )
        };
      }));
    } catch (error) {
      console.error("Error updating project skill:", error);
    }
  };

  const moveProjectSkill = async (projectId: string, skillId: string, direction: "up" | "down") => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const skill = project.skills.find(s => s.id === skillId);
    if (!skill) return;

    const sameLevelSkills = [...project.skills]
      .filter(s => s.level === skill.level)
      .sort((a, b) => a.y - b.y);
    
    const currentIndex = sameLevelSkills.findIndex(s => s.id === skillId);
    
    let neighborIndex: number;
    if (direction === "up") {
      neighborIndex = currentIndex - 1;
    } else {
      neighborIndex = currentIndex + 1;
    }

    if (neighborIndex < 0 || neighborIndex >= sameLevelSkills.length) return;

    const neighbor = sameLevelSkills[neighborIndex];
    const currentY = skill.y;
    const neighborY = neighbor.y;

    const isCurrentFinal = skill.isFinalNode === 1;
    const isNeighborFinal = neighbor.isFinalNode === 1;

    let swapFinalNode = false;
    if (isCurrentFinal || isNeighborFinal) {
      swapFinalNode = true;
    }

    const currentDeps = skill.dependencies;
    const neighborDeps = neighbor.dependencies;

    // levelPosition and status must swap along with y — see comment in moveSkill.
    const currentLevelPosition = skill.levelPosition;
    const neighborLevelPosition = neighbor.levelPosition;
    const currentStatus = skill.status;
    const neighborStatus = neighbor.status;

    try {
      const updates: Promise<Response>[] = [
        fetch(`/api/skills/${skillId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            y: neighborY,
            levelPosition: neighborLevelPosition,
            status: neighborStatus,
            dependencies: neighborDeps,
            fromReorder: true,
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 1 } : {})
          }),
        }),
        fetch(`/api/skills/${neighbor.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            y: currentY,
            levelPosition: currentLevelPosition,
            status: currentStatus,
            dependencies: currentDeps,
            fromReorder: true,
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 1 } : {})
          }),
        })
      ];

      await Promise.all(updates);

      setProjects(prev => prev.map(project => {
        if (project.id !== projectId) return project;
        return {
          ...project,
          skills: project.skills.map(s => {
            if (s.id === skillId) {
              return {
                ...s,
                y: neighborY,
                levelPosition: neighborLevelPosition,
                status: neighborStatus,
                dependencies: neighborDeps,
                ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 0 } : {}),
                ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 1 } : {})
              };
            }
            if (s.id === neighbor.id) {
              return {
                ...s,
                y: currentY,
                levelPosition: currentLevelPosition,
                status: currentStatus,
                dependencies: currentDeps,
                ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 0 } : {}),
                ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 1 } : {})
              };
            }
            return s;
          })
        };
      }));
    } catch (error) {
      console.error("Error moving project skill:", error);
    }
  };

  const createArea = async (name: string, description: string, icon: string) => {
    try {
      // Use crypto.randomUUID() to ensure globally unique IDs (prevents duplicates when users create areas with same name)
      const id = crypto.randomUUID();
      console.log(`[createArea] Creating area with id="${id}", name="${name}"`);
      
      // Helper to determine area color based on keywords
      const getAreaColor = (areaName: string): string => {
        const lowerName = areaName.toLowerCase();
        if (lowerName.includes("música") || lowerName.includes("musica") || lowerName.includes("guitarra") || lowerName.includes("piano")) return "#c85a2a";
        if (lowerName.includes("meditación") || lowerName.includes("meditacion") || lowerName.includes("yoga")) return "#7F77DD";
        if (lowerName.includes("surf") || lowerName.includes("ola") || lowerName.includes("agua") || lowerName.includes("natación")) return "#378ADD";
        if (lowerName.includes("intelecto") || lowerName.includes("lectura") || lowerName.includes("literatura")) return "#1D9E75";
        if (lowerName.includes("casa") || lowerName.includes("hogar") || lowerName.includes("cocina")) return "#BA7517";
        return "#c85a2a";
      };

      const response = await fetch("/api/areas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name,
          icon,
          color: getAreaColor(name),
          description,
          unlockedLevel: 1,
          nextLevelToAssign: 1
        }),
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to create area: ${response.status} ${errorText}`);
      }
      
      const newArea = await response.json();
      console.log(`[createArea] Area created with:`, { id: newArea.id, name: newArea.name, skills: newArea.skills?.length || 0 });
      
      // Important: Only try to generate level if area has no skills yet
      if (!newArea.skills || newArea.skills.length === 0) {
        console.log(`[createArea] No skills in new area, calling generate-level...`);
        const generateResponse = await fetch(`/api/areas/${newArea.id}/generate-level`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: 1 }),
        });
        
        console.log(`[createArea] Generate level response status: ${generateResponse.status}`);
        
        if (generateResponse.ok) {
          const data = await generateResponse.json();
          console.log(`[createArea] Generated level data:`, { 
            createdSkills: data.createdSkills?.length || 0,
            updatedArea: data.updatedArea?.id 
          });
          const createdSkills = data.createdSkills || [];
          setAreas(prev => [...prev, { ...newArea, skills: createdSkills }]);
          console.log(`[createArea] ✓ Area created with ${createdSkills.length} initial skills`);
        } else {
          const errorText = await generateResponse.text();
          console.error(`[createArea] ✗ Generate level failed with status ${generateResponse.status}: ${errorText}`);
          setAreas(prev => [...prev, { ...newArea, skills: [] }]);
        }
      } else {
        console.log(`[createArea] Area already has skills (${newArea.skills.length}), skipping generate-level`);
        setAreas(prev => [...prev, newArea]);
      }
      
      setActiveAreaId(newArea.id);
    } catch (error) {
      console.error("✗ Error creating area:", error);
    }
  };

  const deleteArea = async (areaId: string) => {
    try {
      const response = await fetch(`/api/areas/${areaId}`, {
        method: "DELETE",
      });
      
      if (!response.ok) {
        throw new Error("Failed to delete area");
      }
      
      setAreas(prev => {
        const filtered = prev.filter(a => a.id !== areaId);
        if (activeAreaId === areaId && filtered.length > 0) {
          setActiveAreaId(filtered[0].id);
        }
        return filtered;
      });
      
      setArchivedAreas(prev => prev.filter(a => a.id !== areaId));
    } catch (error) {
      console.error("Error deleting area:", error);
    }
  };

  const archiveArea = async (areaId: string) => {
    try {
      const response = await fetch(`/api/areas/${areaId}/archive`, {
        method: "PATCH",
      });
      
      if (!response.ok) {
        throw new Error("Failed to archive area");
      }
      
      setAreas(prev => {
        const filtered = prev.filter(a => a.id !== areaId);
        if (activeAreaId === areaId && filtered.length > 0) {
          setActiveAreaId(filtered[0].id);
        } else if (activeAreaId === areaId) {
          setActiveAreaId("");
        }
        return filtered;
      });
    } catch (error) {
      console.error("Error archiving area:", error);
    }
  };

  const unarchiveArea = async (areaId: string) => {
    try {
      const response = await fetch(`/api/areas/${areaId}/unarchive`, {
        method: "PATCH",
      });
      
      if (!response.ok) {
        throw new Error("Failed to unarchive area");
      }
      
      const area = await response.json();
      const skillsResponse = await fetch(`/api/areas`);
      const allAreas = await skillsResponse.json();
      const restoredArea = allAreas.find((a: Area) => a.id === areaId);
      if (restoredArea) {
        setAreas(prev => [...prev, restoredArea]);
        setArchivedAreas(prev => prev.filter(a => a.id !== areaId));
      }
    } catch (error) {
      console.error("Error unarchiving area:", error);
    }
  };

  const createProject = async (name: string, description: string, icon: string) => {
    try {
      const id = crypto.randomUUID();
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name,
          icon,
          description,
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to create project");
      }
      
      const newProject = await response.json();
      
      const generateResponse = await fetch(`/api/projects/${newProject.id}/generate-level`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: 1 }),
      });
      
      if (generateResponse.ok) {
        const { createdSkills } = await generateResponse.json();
        setProjects(prev => [...prev, { ...newProject, skills: withAllCreatedLevels(newProject, createdSkills) }]);
      } else {
        setProjects(prev => [...prev, { ...newProject, skills: newProject.skills ?? [] }]);
      }
      
      handleSetActiveProjectId(newProject.id);
    } catch (error) {
      console.error("Error creating project:", error);
    }
  };

  const createSideQuest = async (name: string, description: string, icon: string) => {
    try {
      const id = crypto.randomUUID();
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name,
          icon,
          description,
          questType: "side",
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to create side quest");
      }
      
      const newProject = await response.json();
      
      const generateResponse = await fetch(`/api/projects/${newProject.id}/generate-level`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: 1 }),
      });
      
      if (generateResponse.ok) {
        const { createdSkills } = await generateResponse.json();
        setProjects(prev => [...prev, { ...newProject, skills: withAllCreatedLevels(newProject, createdSkills) }]);
      } else {
        setProjects(prev => [...prev, { ...newProject, skills: newProject.skills ?? [] }]);
      }
      
      handleSetActiveProjectId(newProject.id);
    } catch (error) {
      console.error("Error creating side quest:", error);
    }
  };

  const createEmergentQuest = async (name: string, description: string, icon: string, firstNodeTitle: string, firstNodeAction: string) => {
    try {
      const id = crypto.randomUUID();
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name,
          icon,
          description,
          questType: "emergent",
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to create emergent quest");
      }
      
      const newProject = await response.json();
      
      const generateResponse = await fetch(`/api/projects/${newProject.id}/generate-level`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: 1 }),
      });
      
      if (generateResponse.ok) {
        const { createdSkills } = await generateResponse.json();
        // Update first skill node with the provided title and action
        if (createdSkills.length > 0) {
          const firstSkillId = createdSkills[0].id;
          await fetch(`/api/skills/${firstSkillId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              title: firstNodeTitle,
              description: firstNodeAction 
            }),
          });
          createdSkills[0].title = firstNodeTitle;
          createdSkills[0].description = firstNodeAction;
        }
        setProjects(prev => [...prev, { ...newProject, skills: withAllCreatedLevels(newProject, createdSkills) }]);
      } else {
        setProjects(prev => [...prev, { ...newProject, skills: newProject.skills ?? [] }]);
      }
      
      handleSetActiveProjectId(newProject.id);
    } catch (error) {
      console.error("Error creating emergent quest:", error);
    }
  };

  const createExperienceQuest = async (name: string, description: string, icon: string) => {
    try {
      const id = crypto.randomUUID();
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name,
          icon,
          description,
          questType: "experience",
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to create experience quest");
      }
      
      const newProject = await response.json();
      
      const generateResponse = await fetch(`/api/projects/${newProject.id}/generate-level`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: 1 }),
      });
      
      if (generateResponse.ok) {
        const { createdSkills } = await generateResponse.json();
        setProjects(prev => [...prev, { ...newProject, skills: withAllCreatedLevels(newProject, createdSkills) }]);
      } else {
        setProjects(prev => [...prev, { ...newProject, skills: newProject.skills ?? [] }]);
      }
      
      handleSetActiveProjectId(newProject.id);
    } catch (error) {
      console.error("Error creating experience quest:", error);
    }
  };

  const deleteProject = async (projectId: string) => {
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: "DELETE",
      });
      
      if (!response.ok) {
        throw new Error("Failed to delete project");
      }
      
      setProjects(prev => prev.filter(p => p.id !== projectId));
      setArchivedProjects(prev => prev.filter(p => p.id !== projectId));
    } catch (error) {
      console.error("Error deleting project:", error);
    }
  };

  const archiveProject = async (projectId: string) => {
    try {
      const response = await fetch(`/api/projects/${projectId}/archive`, {
        method: "PATCH",
      });
      
      if (!response.ok) {
        throw new Error("Failed to archive project");
      }
      
      setProjects(prev => {
        const filtered = prev.filter(p => p.id !== projectId);
        if (activeProjectId === projectId && filtered.length > 0) {
          setActiveProjectId(filtered[0].id);
        } else if (activeProjectId === projectId) {
          setActiveProjectId("");
        }
        return filtered;
      });
    } catch (error) {
      console.error("Error archiving project:", error);
    }
  };

  const unarchiveProject = async (projectId: string) => {
    try {
      const response = await fetch(`/api/projects/${projectId}/unarchive`, {
        method: "PATCH",
      });
      
      if (!response.ok) {
        throw new Error("Failed to unarchive project");
      }
      
      const projectsResponse = await fetch(`/api/projects`);
      const allProjects = await projectsResponse.json();
      const restoredProject = allProjects.find((p: Project) => p.id === projectId);
      if (restoredProject) {
        setProjects(prev => [...prev, restoredProject]);
        setArchivedProjects(prev => prev.filter(p => p.id !== projectId));
      }
    } catch (error) {
      console.error("Error unarchiving project:", error);
    }
  };

  const updateAreaDetails = async (areaId: string, updates: { name?: string; description?: string; icon?: string }) => {
    try {
      const response = await fetch(`/api/areas/${areaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      if (!response.ok) {
        throw new Error("Failed to update area");
      }

      setAreas(prev => prev.map(a =>
        a.id === areaId ? { ...a, ...updates } : a
      ));
    } catch (error) {
      console.error("Error updating area:", error);
    }
  };

  const updateProjectDetails = async (projectId: string, updates: { name?: string; description?: string; icon?: string }) => {
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      if (!response.ok) {
        throw new Error("Failed to update project");
      }

      setProjects(prev => prev.map(p =>
        p.id === projectId ? { ...p, ...updates } : p
      ));
    } catch (error) {
      console.error("Error updating project:", error);
    }
  };

  const setQuestUpcoming = async (
    kind: "area" | "project",
    id: string,
    upcoming: boolean,
    scheduledUnlockAt: string | null = null,
  ) => {
    const patch = {
      upcoming: upcoming ? 1 : 0,
      scheduledUnlockAt: upcoming ? scheduledUnlockAt : null,
    } as const;
    try {
      const response = await fetch(`/api/${kind === "area" ? "areas" : "projects"}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        throw new Error("Failed to update quest schedule");
      }
      if (kind === "area") {
        setAreas(prev => prev.map(a => (a.id === id ? { ...a, ...patch } : a)));
      } else {
        setProjects(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)));
      }
    } catch (error) {
      console.error("Error updating quest schedule:", error);
    }
  };

  // Auto-activate any "Próximos" quest whose scheduled unlock moment has passed
  // while the app stays open (the server also sweeps this on every load).
  useEffect(() => {
    const releaseDue = () => {
      const now = Date.now();
      areas.forEach(a => {
        if (a.upcoming === 1 && a.scheduledUnlockAt && new Date(a.scheduledUnlockAt).getTime() <= now) {
          setQuestUpcoming("area", a.id, false);
        }
      });
      projects.forEach(p => {
        if (p.upcoming === 1 && p.scheduledUnlockAt && new Date(p.scheduledUnlockAt).getTime() <= now) {
          setQuestUpcoming("project", p.id, false);
        }
      });
    };
    releaseDue();
    const interval = window.setInterval(releaseDue, 30000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areas, projects]);

  const loadArchivedAreas = async () => {
    try {
      const response = await fetch("/api/areas/archived");
      const data = await response.json();
      setArchivedAreas(data);
    } catch (error) {
      console.error("Error loading archived areas:", error);
    }
  };

  const loadArchivedProjects = async () => {
    try {
      const response = await fetch("/api/projects/archived");
      const data = await response.json();
      setArchivedProjects(data);
    } catch (error) {
      console.error("Error loading archived projects:", error);
    }
  };

  const enterSubSkillTree = async (skillId: string, skillTitle: string) => {
    try {
      const response = await fetch(`/api/skills/${skillId}/subskills`);
      let skills = await response.json();
      
      if (skills.length === 0) {
        const generateResponse = await fetch(`/api/skills/${skillId}/subskills/generate-level`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: 1 }),
        });
        
        if (generateResponse.ok) {
          const { createdSkills } = await generateResponse.json();
          skills = createdSkills;
        }
      }
      
      setParentSkillStack(prev => [...prev, { id: skillId, title: skillTitle }]);
      setActiveParentSkillId(skillId);
      setSubSkills(skills);
    } catch (error) {
      console.error("Error entering sub-skill tree:", error);
    }
  };

  // Vuelve a pedir los sub-nodos del sub-árbol abierto (p.ej. después de editarlo desde el Skill Designer).
  const refreshSubSkills = async () => {
    if (!activeParentSkillId) return;
    setSubSkills(await fetchSubSkills(activeParentSkillId));
  };

  const exitSubSkillTree = () => {
    if (parentSkillStack.length <= 1) {
      setActiveParentSkillId(null);
      setParentSkillStack([]);
      setSubSkills([]);
    } else {
      const newStack = parentSkillStack.slice(0, -1);
      const previousParent = newStack[newStack.length - 1];
      setParentSkillStack(newStack);
      setActiveParentSkillId(previousParent.id);
      fetch(`/api/skills/${previousParent.id}/subskills`)
        .then(res => res.json())
        .then(skills => setSubSkills(skills))
        .catch(err => console.error("Error loading parent sub-skills:", err));
    }
  };

  const toggleSubSkillStatus = async (skillId: string) => {
    const skill = subSkills.find(s => s.id === skillId);
    if (!skill) return;

    // First node of any level is immutable - cannot be toggled
    if (skill.levelPosition === 1) {
      return;
    }

    const skillsInLevel = subSkills.filter(s => s.level === skill.level);
    const maxLevelPosition = Math.max(...skillsInLevel.map(s => s.levelPosition ?? 0));
    const isLastNodeOfLevel = skill.levelPosition === maxLevelPosition;
    const nodesSortedByPosition = [...skillsInLevel].sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0));
    const currentNodeIndexByPosition = nodesSortedByPosition.findIndex(s => s.id === skill.id);
    const predecessorByPosition = currentNodeIndexByPosition > 0 ? nodesSortedByPosition[currentNodeIndexByPosition - 1] : null;

    // Final node is always the current last node by position (see toggleSkillStatus for
    // why OR-ing with the stored isFinalNode flag caused non-final confirms to open a level).
    const isFinalNodeByPosition = isLastNodeOfLevel;

    // Confirmation gate: predecessor in levelPosition chain must be mastered
    if (skill.status === "available" && predecessorByPosition && predecessorByPosition.status !== "mastered") {
      return;
    }

    // Check if next node has a title (except for final nodes)
    if (skill.status === "available" && !isLastNodeOfLevel && !isFinalNodeByPosition) {
      const currentNodeIndex = nodesSortedByPosition.findIndex(s => s.id === skill.id);
      const nextNode = nodesSortedByPosition[currentNodeIndex + 1];
      
      if (nextNode) {
        const hasValidTitle = nextNode.title && 
          !nextNode.title.toLowerCase().includes("challenge") && 
          !nextNode.title.toLowerCase().includes("objective quest");
        
        if (!hasValidTitle) {
          return; // Block the action
        }
      }
    }

    const nextStatus: Record<SkillStatus, SkillStatus> = {
      "locked": "locked",
      "available": "mastered",
      "mastered": "available"
    };

    const newStatus = nextStatus[skill.status];

    // The final node of a sub-skill tree (the last position of its level) completes the
    // whole tree once mastered. Unlike areas/projects, sub-skill trees never grow further
    // levels -- there is nothing left to unlock inside them, so this is the true end.
    const hasStar = isFinalNodeByPosition;
    const isCompletingTree = hasStar && newStatus === "mastered";

    try {
      const response = await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      // El server rechaza confirmar/desconfirmar fuera de orden (ver PATCH /api/skills/:id).
      if (!response.ok) throw new Error(`Skill status update rejected: ${response.status}`);

      setSubSkills(prev => prev.map(s =>
        s.id === skillId ? { ...s, status: newStatus } : s
      ));

      if (isCompletingTree) {
        triggerCompleted();

        // Unlock the parent skill when final node is mastered
        if (activeParentSkillId) {
          await fetch(`/api/skills/${activeParentSkillId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "available", fromSubtaskCompletion: true }),
          });

          // Update local state for areas
          setAreas(prev => prev.map(area => ({
            ...area,
            skills: area.skills.map(s =>
              s.id === activeParentSkillId ? { ...s, status: "available" as SkillStatus } : s
            )
          })));

          // Update local state for projects
          setProjects(prev => prev.map(project => ({
            ...project,
            skills: project.skills.map(s =>
              s.id === activeParentSkillId ? { ...s, status: "available" as SkillStatus } : s
            )
          })));
        }

        // Let the "completed" banner play out (triggerCompleted clears it after 2s, plus its
        // own fade-out), then leave the sub-skill view entirely and land back on the area's/
        // project's own skill tree page instead of lingering on the now-finished mini-tree.
        setTimeout(() => {
          setActiveParentSkillId(null);
          setParentSkillStack([]);
          setSubSkills([]);
        }, 2500);
      } else if (newStatus === "mastered") {
        // Close the unlock gate before the next node is allowed to appear available.
        setUnlockGateOpen(false);

        // Waits for anything already showing/queued (e.g. the node's own staged xp/fuerza/poder
        // from Step 3) to clear first, so quest updated always lands last.
        scheduleQuestUpdated(0);
      }
    } catch (error) {
      console.error("Error toggling sub-skill status:", error);
    }
  };

  const updateSubSkill = async (skillId: string, updates: { title?: string; description?: string; feedback?: string; experiencePoints?: number; plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; reflectionPrompt?: string; reflectionEntries?: { date: string; time?: string; text: string }[]; isReflection?: 0 | 1; isSideQuest?: 0 | 1 }) => {
    try {
      await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      setSubSkills(prev => prev.map(s => 
        s.id === skillId ? { ...s, ...updates } : s
      ));
    } catch (error) {
      console.error("Error updating sub-skill:", error);
    }
  };

  const deleteSubSkill = async (skillId: string) => {
    const skillToDelete = subSkills.find(s => s.id === skillId);
    if (!skillToDelete) return;

    // Computed from actual position, not the stored isFinalNode flag -- see matching comment
    // in deleteSkill for why the flag goes stale and silently skips the completion cascade.
    const levelSkills = subSkills.filter(s => s.level === skillToDelete.level);
    const wasIsFinalNode = !levelSkills.some(s => s.id !== skillId && s.y > skillToDelete.y);
    let newFinalNodeId: string | null = null;

    if (wasIsFinalNode) {
      const sameLevelSkills = levelSkills
        .filter(s => s.id !== skillId)
        .sort((a, b) => a.y - b.y);
      if (sameLevelSkills.length > 0) {
        newFinalNodeId = sameLevelSkills[sameLevelSkills.length - 1].id;
      }
    }

    try {
      const deleteResponse = await fetch(`/api/skills/${skillId}`, { method: "DELETE" });
      if (!deleteResponse.ok) {
        throw new Error(`Error al eliminar sub-skill: ${deleteResponse.status}`);
      }

      // Dependents, positions, y and the final-node flag all come from the server - see
      // deleteSkill (patching them from this snapshot left gaps on back-to-back deletes).
      setSubSkills(prev => prev.filter(s => s.id !== skillId));
      if (activeParentSkillId) setSubSkills(await fetchSubSkills(activeParentSkillId));

      // If the node that just inherited final-node status was already mastered, the tree
      // was effectively already completed - see matching comment in deleteSkill. Sub-skill
      // trees never grow further levels (see toggleSubSkillStatus), so this promoted node
      // being mastered means the whole tree is done: complete it and leave the view, same
      // as mastering the final node directly would.
      if (newFinalNodeId) {
        const newFinalNode = subSkills.find(s => s.id === newFinalNodeId);

        if (newFinalNode && newFinalNode.status === "mastered" && activeParentSkillId) {
          triggerCompleted();

          await fetch(`/api/skills/${activeParentSkillId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "available", fromSubtaskCompletion: true }),
          });

          setAreas(prev => prev.map(area => ({
            ...area,
            skills: area.skills.map(s => s.id === activeParentSkillId ? { ...s, status: "available" as SkillStatus } : s)
          })));
          setProjects(prev => prev.map(project => ({
            ...project,
            skills: project.skills.map(s => s.id === activeParentSkillId ? { ...s, status: "available" as SkillStatus } : s)
          })));

          // Let the "completed" banner play out, then leave the sub-skill view entirely.
          setTimeout(() => {
            setActiveParentSkillId(null);
            setParentSkillStack([]);
            setSubSkills([]);
          }, 2500);
        }
      }
    } catch (error) {
      console.error("Error deleting sub-skill:", error);
      alert(`Error al eliminar sub-skill: ${error instanceof Error ? error.message : "Error desconocido"}`);
    }
  };

  const deleteSubSkillTree = async () => {
    if (!activeParentSkillId) return;
    
    try {
      const response = await fetch(`/api/skills/${activeParentSkillId}/subskills`, { method: "DELETE" });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Error al borrar las sub-habilidades");
      }
      setSubSkills([]);
      exitSubSkillTree();
    } catch (error) {
      console.error("Error deleting sub-skill tree:", error);
      throw error;
    }
  };

  const toggleSubSkillLock = async (skillId: string) => {
    const skill = subSkills.find(s => s.id === skillId);
    if (!skill) return;

    const isLocked = skill.status === "locked";

    // Once the parent skill (the node whose title leads into this tree) is confirmed, its
    // sub-skill tree is closed -- block force-unlocking anything still locked inside it.
    if (isLocked) {
      const parentSkill = activeParentSkillId
        ? (activeArea?.skills.find(s => s.id === activeParentSkillId) ?? activeProject?.skills.find(s => s.id === activeParentSkillId))
        : undefined;
      if (parentSkill?.status === "mastered") return;
    }

    const newStatus = isLocked ? "available" : "locked";
    const newManualLock = isLocked ? 0 : 1;

    try {
      await fetch(`/api/skills/${skillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          status: newStatus,
          manualLock: newManualLock
        }),
      });

      setSubSkills(prev => prev.map(s => 
        s.id === skillId 
          ? { ...s, status: newStatus, manualLock: newManualLock } 
          : s
      ));
    } catch (error) {
      console.error("Error toggling sub-skill lock:", error);
    }
  };

  const moveSubSkill = async (skillId: string, direction: "up" | "down") => {
    const skill = subSkills.find(s => s.id === skillId);
    if (!skill) return;

    const sameLevelSkills = [...subSkills]
      .filter(s => s.level === skill.level)
      .sort((a, b) => a.y - b.y);
    
    const currentIndex = sameLevelSkills.findIndex(s => s.id === skillId);
    
    let neighborIndex: number;
    if (direction === "up") {
      neighborIndex = currentIndex - 1;
    } else {
      neighborIndex = currentIndex + 1;
    }

    if (neighborIndex < 0 || neighborIndex >= sameLevelSkills.length) return;

    const neighbor = sameLevelSkills[neighborIndex];
    const currentY = skill.y;
    const neighborY = neighbor.y;

    const isCurrentFinal = skill.isFinalNode === 1;
    const isNeighborFinal = neighbor.isFinalNode === 1;

    let swapFinalNode = false;
    if (isCurrentFinal || isNeighborFinal) {
      swapFinalNode = true;
    }

    const currentDeps = skill.dependencies;
    const neighborDeps = neighbor.dependencies;

    // levelPosition and status must swap along with y — see comment in moveSkill.
    const currentLevelPosition = skill.levelPosition;
    const neighborLevelPosition = neighbor.levelPosition;
    const currentStatus = skill.status;
    const neighborStatus = neighbor.status;

    try {
      await Promise.all([
        fetch(`/api/skills/${skillId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            y: neighborY,
            levelPosition: neighborLevelPosition,
            status: neighborStatus,
            dependencies: neighborDeps,
            fromReorder: true,
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 1 } : {})
          }),
        }),
        fetch(`/api/skills/${neighbor.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            y: currentY,
            levelPosition: currentLevelPosition,
            status: currentStatus,
            dependencies: currentDeps,
            fromReorder: true,
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 1 } : {})
          }),
        })
      ]);

      setSubSkills(prev => prev.map(s => {
        if (s.id === skillId) {
          return {
            ...s,
            y: neighborY,
            levelPosition: neighborLevelPosition,
            status: neighborStatus,
            dependencies: neighborDeps,
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 1 } : {})
          };
        }
        if (s.id === neighbor.id) {
          return {
            ...s,
            y: currentY,
            levelPosition: currentLevelPosition,
            status: currentStatus,
            dependencies: currentDeps,
            ...(swapFinalNode && isNeighborFinal ? { isFinalNode: 0 } : {}),
            ...(swapFinalNode && isCurrentFinal ? { isFinalNode: 1 } : {})
          };
        }
        return s;
      }));
    } catch (error) {
      console.error("Error moving sub-skill:", error);
    }
  };

  const addSkillBelow = async (areaId: string, skillId: string, title: string = "", copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; isSideQuest?: 0 | 1; isReflection?: 0 | 1 }) => {
    const area = areas.find(a => a.id === areaId);
    if (!area) return;

    const clickedSkill = area.skills.find(s => s.id === skillId);
    if (!clickedSkill) return;

    const sameLevelSkills = area.skills
      .filter(s => s.level === clickedSkill.level)
      .sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));

    const finalNode = sameLevelSkills[sameLevelSkills.length - 1];
    // Always insert immediately below the clicked node -- even when it's currently the
    // final node of the level. In that case there's nothing after it to shift, so the new
    // node simply becomes the new final node (by position), and the old final node keeps
    // its own slot/dependencies untouched instead of being pushed further down.
    const newLevelPosition = (clickedSkill.levelPosition || 0) + 1;
    const newY = clickedSkill.y + 150;
    const newStatus: SkillStatus = clickedSkill.status === "mastered" ? "available" : "locked";

    try {
      // Only shift same-level nodes to avoid corrupting levelPositions in other levels
      const nodesToShift = area.skills.filter(s =>
        s.level === clickedSkill.level && s.y > clickedSkill.y
      );
      for (const node of nodesToShift) {
        await fetch(`/api/skills/${node.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ y: node.y + 150, levelPosition: (node.levelPosition || 0) + 1 }),
        });
      }

      const newSkillData = {
        areaId,
        title,
        description: "",
        x: clickedSkill.x,
        y: newY,
        status: newStatus,
        dependencies: [clickedSkill.id],
        level: clickedSkill.level,
        levelPosition: newLevelPosition,
        isFinalNode: 0,
        manualLock: 0,
        ...(copyFields?.plannedDate !== undefined ? { plannedDate: copyFields.plannedDate } : {}),
        ...(copyFields?.plannedDuration !== undefined ? { plannedDuration: copyFields.plannedDuration } : {}),
        ...(copyFields?.isSideQuest ? { isSideQuest: 1 } : {}),
        ...(copyFields?.isReflection ? { isReflection: 1 } : {}),
      };

      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newSkillData),
      });
      const newSkill = await response.json();

      // If the final node depended directly on the clicked node, reroute that dependency
      // through the new node now sitting between them (no-op when clicked was itself final).
      if (finalNode && ensureDependenciesArray(finalNode.dependencies).includes(clickedSkill.id)) {
        const updatedDeps = ensureDependenciesArray(finalNode.dependencies).map(d => d === clickedSkill.id ? newSkill.id : d);
        await fetch(`/api/skills/${finalNode.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dependencies: updatedDeps }),
        });
      }
      setAreas(prev => prev.map(a => {
        if (a.id !== areaId) return a;
        return {
          ...a,
          skills: [
            ...a.skills.map(s => {
              let updated = { ...s };
              if (s.level === clickedSkill.level && s.y > clickedSkill.y) updated = { ...updated, y: s.y + 150, levelPosition: (s.levelPosition || 0) + 1 };
              if (finalNode && s.id === finalNode.id && ensureDependenciesArray(finalNode.dependencies).includes(clickedSkill.id)) {
                updated = { ...updated, dependencies: ensureDependenciesArray(s.dependencies).map(d => d === clickedSkill.id ? newSkill.id : d) };
              }
              return updated;
            }),
            newSkill
          ]
        };
      }));
      // The server renumbers the level on insert; resync so any sibling our local
      // shift missed doesn't stay drawn on top of the new node.
      await refreshAllAreas();
    } catch (error) {
      console.error("Error adding skill below:", error);
    }
  };

  const addProjectSkillBelow = async (projectId: string, skillId: string, title: string = "?", copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; isSideQuest?: 0 | 1; isReflection?: 0 | 1 }) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const clickedSkill = project.skills.find(s => s.id === skillId);
    if (!clickedSkill) return;

    const sameLevelSkills = project.skills
      .filter(s => s.level === clickedSkill.level)
      .sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));

    const finalNode = sameLevelSkills[sameLevelSkills.length - 1];
    // Always insert immediately below the clicked node -- even when it's currently the
    // final node of the level. In that case there's nothing after it to shift, so the new
    // node simply becomes the new final node (by position), and the old final node keeps
    // its own slot/dependencies untouched instead of being pushed further down.
    const newLevelPosition = (clickedSkill.levelPosition || 0) + 1;
    const newY = clickedSkill.y + 150;
    const newStatus: SkillStatus = clickedSkill.status === "mastered" ? "available" : "locked";

    try {
      // Only shift same-level nodes to avoid corrupting levelPositions in other levels
      const nodesToShift = project.skills.filter(s =>
        s.level === clickedSkill.level && s.y > clickedSkill.y
      );
      for (const node of nodesToShift) {
        await fetch(`/api/skills/${node.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ y: node.y + 150, levelPosition: (node.levelPosition || 0) + 1 }),
        });
      }

      const newSkillData = {
        projectId,
        title,
        description: "",
        x: clickedSkill.x,
        y: newY,
        status: newStatus,
        dependencies: [clickedSkill.id],
        level: clickedSkill.level,
        levelPosition: newLevelPosition,
        isFinalNode: 0,
        manualLock: 0,
        ...(copyFields?.plannedDate !== undefined ? { plannedDate: copyFields.plannedDate } : {}),
        ...(copyFields?.plannedDuration !== undefined ? { plannedDuration: copyFields.plannedDuration } : {}),
        ...(copyFields?.isSideQuest ? { isSideQuest: 1 } : {}),
        ...(copyFields?.isReflection ? { isReflection: 1 } : {}),
      };

      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newSkillData),
      });
      const newSkill = await response.json();

      // If the final node depended directly on the clicked node, reroute that dependency
      // through the new node now sitting between them (no-op when clicked was itself final).
      if (finalNode && ensureDependenciesArray(finalNode.dependencies).includes(clickedSkill.id)) {
        const updatedDeps = ensureDependenciesArray(finalNode.dependencies).map(d => d === clickedSkill.id ? newSkill.id : d);
        await fetch(`/api/skills/${finalNode.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dependencies: updatedDeps }),
        });
      }
      setProjects(prev => prev.map(p => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          skills: [
            ...p.skills.map(s => {
              let updated = { ...s };
              if (s.level === clickedSkill.level && s.y > clickedSkill.y) updated = { ...updated, y: s.y + 150, levelPosition: (s.levelPosition || 0) + 1 };
              if (finalNode && s.id === finalNode.id && ensureDependenciesArray(finalNode.dependencies).includes(clickedSkill.id)) {
                updated = { ...updated, dependencies: ensureDependenciesArray(s.dependencies).map(d => d === clickedSkill.id ? newSkill.id : d) };
              }
              return updated;
            }),
            newSkill
          ]
        };
      }));
      // The server renumbers the level on insert; resync so any sibling our local
      // shift missed doesn't stay drawn on top of the new node.
      await refreshAllProjects();
    } catch (error) {
      console.error("Error adding project skill below:", error);
    }
  };

  const addSubSkillBelow = async (skillId: string, title: string = "?", copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; isSideQuest?: 0 | 1; isReflection?: 0 | 1 }) => {
    const clickedSkill = subSkills.find(s => s.id === skillId);
    if (!clickedSkill || !activeParentSkillId) return;

    const sameLevelSkills = subSkills
      .filter(s => s.level === clickedSkill.level)
      .sort((a, b) => a.y - b.y);

    const finalNode = sameLevelSkills.find(s => s.isFinalNode === 1);
    const newY = clickedSkill.y + 150;

    try {
      const nodesToShift = subSkills.filter(s => s.y > clickedSkill.y);
      for (const node of nodesToShift) {
        const newNodeY = node.y + 150;
        const newLevelPosition = (node.levelPosition || 0) + 1;
        await fetch(`/api/skills/${node.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ y: newNodeY, levelPosition: newLevelPosition }),
        });
      }

      const newSkillData = {
        parentSkillId: activeParentSkillId,
        title,
        description: "",
        x: clickedSkill.x,
        y: newY,
        status: "locked" as SkillStatus,
        dependencies: [clickedSkill.id],
        level: clickedSkill.level,
        levelPosition: (clickedSkill.levelPosition || 0) + 1,
        isFinalNode: 0,
        manualLock: 0,
        ...(copyFields?.plannedDate !== undefined ? { plannedDate: copyFields.plannedDate } : {}),
        ...(copyFields?.plannedDuration !== undefined ? { plannedDuration: copyFields.plannedDuration } : {}),
        ...(copyFields?.isSideQuest ? { isSideQuest: 1 } : {}),
        ...(copyFields?.isReflection ? { isReflection: 1 } : {}),
      };

      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newSkillData),
      });
      const newSkill = await response.json();

      if (finalNode && ensureDependenciesArray(finalNode.dependencies).includes(clickedSkill.id)) {
        const updatedDeps = ensureDependenciesArray(finalNode.dependencies).map(d => d === clickedSkill.id ? newSkill.id : d);
        await fetch(`/api/skills/${finalNode.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dependencies: updatedDeps }),
        });
      }

      setSubSkills(prev => [
        ...prev.map(s => {
          let updated = { ...s };
          if (s.y > clickedSkill.y) {
            updated = { ...updated, y: s.y + 150, levelPosition: (s.levelPosition || 0) + 1 };
          }
          if (finalNode && s.id === finalNode.id && ensureDependenciesArray(finalNode.dependencies).includes(clickedSkill.id)) {
            const updatedDeps = ensureDependenciesArray(s.dependencies).map(d => d === clickedSkill.id ? newSkill.id : d);
            updated = { ...updated, dependencies: updatedDeps };
          }
          return updated;
        }),
        newSkill
      ]);

      // El último sub-nodo creado pasa a ser el final del nivel (ver subskill-tree.ts).
      const parentSkillId = activeParentSkillId;
      await makeLastCreatedSubSkillFinal(parentSkillId, clickedSkill.level, newSkill.id);
      setSubSkills(await fetchSubSkills(parentSkillId));
    } catch (error) {
      console.error("Error adding sub-skill below:", error);
    }
  };

  // Crea un nodo nuevo en el lugar del nodo desbloqueado (available) del área/quest: el nuevo
  // queda desbloqueado en esa posición y el que estaba ahí pasa a ser el siguiente (bloqueado,
  // dependiendo del nuevo). Se usa al agregar una tarea en "Tareas de hoy" asociada a un
  // área/quest. Si no hay ningún nodo desbloqueado, entra justo después del último confirmado.
  // El server renumera el nivel, recalcula Y y deja como available solo al primero sin
  // confirmar (el nuevo, cuyo status explícito se respeta).
  // SideQuest: takes the place of the level's unlocked node (it becomes the available one)
  // and the node that was unlocked gets locked as the next step, now depending on it.
  // The server renumbers the level and re-locks everything after the new node.
  // If the level has no unlocked node, it's just added below like a regular node.
  const addSideQuestNode = async (kind: "area" | "project" | "sub", parentId: string, skillId: string) => {
    const levelSource = kind === "sub"
      ? subSkills
      : (kind === "area" ? areas.find(a => a.id === parentId) : projects.find(p => p.id === parentId))?.skills;
    const clickedSkill = levelSource?.find(s => s.id === skillId);
    if (!levelSource || !clickedSkill) return;

    const available = levelSource.find(s =>
      s.level === clickedSkill.level && s.status === "available" && (s.levelPosition || 0) > 1
    );
    if (!available) {
      if (kind === "sub") await addSubSkillBelow(skillId, "", { isSideQuest: 1 });
      else if (kind === "project") await addProjectSkillBelow(parentId, skillId, "", { isSideQuest: 1 });
      else await addSkillBelow(parentId, skillId, "", { isSideQuest: 1 });
      return;
    }

    try {
      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(kind === "area" ? { areaId: parentId } : kind === "project" ? { projectId: parentId } : { parentSkillId: parentId }),
          title: "",
          description: "",
          x: available.x,
          y: available.y,
          status: "available",
          dependencies: ensureDependenciesArray(available.dependencies),
          level: available.level,
          levelPosition: available.levelPosition,
          isFinalNode: 0,
          manualLock: 0,
          isSideQuest: 1,
        }),
      });
      if (!response.ok) throw new Error("Failed to create side quest");
      const newSkill: Skill = await response.json();

      await fetch(`/api/skills/${available.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dependencies: [newSkill.id] }),
      });

      if (kind === "area") await refreshAllAreas();
      else if (kind === "project") await refreshAllProjects();
      else setSubSkills(await fetchSubSkills(parentId));
    } catch (error) {
      console.error("Error adding side quest:", error);
    }
  };

  // Se lee el árbol fresco del server (no el estado local): esto puede correr varias veces
  // seguidas sobre el mismo árbol (eventos pendientes) y el estado local quedaría viejo.
  const fetchFreshTree = async (kind: "area" | "project", parentId: string): Promise<Area | Project | undefined> => {
    try {
      const listRes = await fetch(kind === "area" ? "/api/areas" : "/api/projects", { credentials: "include" });
      const list = listRes.ok ? await listRes.json() : [];
      return (Array.isArray(list) ? list : []).find((p: Area | Project) => p.id === parentId);
    } catch (error) {
      console.error("Error loading tree for new node:", error);
      return undefined;
    }
  };

  const buildNewNodeFields = (copyFields?: Parameters<typeof addSkillInPlaceOfAvailable>[3]) => ({
    ...(copyFields?.plannedDate !== undefined ? { plannedDate: copyFields.plannedDate } : {}),
    ...(copyFields?.plannedDuration !== undefined ? { plannedDuration: copyFields.plannedDuration } : {}),
    ...(copyFields?.plannedDeadline ? { plannedDeadline: copyFields.plannedDeadline } : {}),
    ...(copyFields?.plannedStartTime ? { plannedStartTime: copyFields.plannedStartTime } : {}),
    ...(copyFields?.isReflection ? { isReflection: 1 as const } : {}),
    ...(copyFields?.reflectionPrompt ? { reflectionPrompt: copyFields.reflectionPrompt } : {}),
  });

  const addSkillInFirstUnnamed = async (
    kind: "area" | "project",
    parentId: string,
    title: string,
    copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; isReflection?: 0 | 1; reflectionPrompt?: string }
  ): Promise<Skill | null> => {
    const parent = await fetchFreshTree(kind, parentId);
    const target = parent && [...parent.skills].sort(sortByTreeOrder).find(isUnnamedNode);
    if (!target) return null;
    const fields = buildNewNodeFields(copyFields);
    try {
      const res = await fetch(`/api/skills/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, ...fields }),
      });
      if (!res.ok) throw new Error("Failed to rename unnamed node");
      if (kind === "area") await refreshAllAreas();
      else await refreshAllProjects();
      return { ...target, title, ...fields } as Skill;
    } catch (error) {
      console.error("Error filling unnamed node:", error);
      return null;
    }
  };

  const addSkillInPlaceOfAvailable = async (
    kind: "area" | "project",
    parentId: string,
    title: string,
    copyFields?: { plannedDate?: string | null; plannedDuration?: number | null; plannedDeadline?: string | null; plannedStartTime?: string | null; isReflection?: 0 | 1; reflectionPrompt?: string },
    options?: { fillUnnamed?: boolean }
  ): Promise<Skill | null> => {
    const fillUnnamed = options?.fillUnnamed ?? true;
    const parent = await fetchFreshTree(kind, parentId);
    if (!parent) return null;

    const sorted = [...parent.skills].sort(sortByTreeOrder);
    const available = findAvailableNode(sorted);
    const lastMastered = [...sorted].reverse().find(s => s.status === "mastered");
    const anchor = available ?? lastMastered;
    if (!anchor) return null;

    // Con fillUnnamed, la tarea nueva ocupa el lugar de un nodo sin nombre en vez de sumar un
    // nodo más, así el árbol no sigue empujando para adelante los nodos sin nombre.
    const isUnnamed = (s: Skill) => fillUnnamed && isUnnamedNode(s);
    const plannedFields = buildNewNodeFields(copyFields);

    try {
      // El desbloqueado no tiene nombre: se le pone el de la tarea y queda en su lugar.
      if (available && isUnnamed(available)) {
        const res = await fetch(`/api/skills/${available.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, ...plannedFields }),
        });
        if (!res.ok) throw new Error("Failed to rename unnamed node");
        if (kind === "area") await refreshAllAreas();
        else await refreshAllProjects();
        return { ...available, title, ...plannedFields } as Skill;
      }

      const insertPosition = available ? (anchor.levelPosition || 0) : (anchor.levelPosition || 0) + 1;
      // Primer nodo sin nombre que queda después del nuevo en ese nivel: se borra al insertar,
      // para que el nuevo lo reemplace (el server reacomoda dependencias y posiciones).
      const unnamedToReplace = sorted.find(s =>
        s.level === anchor.level && (s.levelPosition || 0) >= insertPosition && s.id !== available?.id && isUnnamed(s)
      );

      const response = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(kind === "area" ? { areaId: parentId } : { projectId: parentId }),
          title,
          description: "",
          x: anchor.x,
          y: available ? anchor.y : anchor.y + 150,
          status: "available",
          dependencies: available ? ensureDependenciesArray(available.dependencies) : [anchor.id],
          level: anchor.level,
          levelPosition: insertPosition,
          isFinalNode: 0,
          manualLock: 0,
          ...plannedFields,
        }),
      });
      if (!response.ok) throw new Error("Failed to create skill");
      const newSkill: Skill = await response.json();

      // El que estaba desbloqueado ahora va después del nuevo: depende de él.
      if (available) {
        await fetch(`/api/skills/${available.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dependencies: [newSkill.id] }),
        });
      }

      if (unnamedToReplace) {
        await fetch(`/api/skills/${unnamedToReplace.id}`, { method: "DELETE" });
      }

      if (kind === "area") await refreshAllAreas();
      else await refreshAllProjects();
      return newSkill;
    } catch (error) {
      console.error("Error adding skill in place of available:", error);
      return null;
    }
  };

  // Eventos de "Tareas de hoy" asociados a un área/quest cuyo día ya llegó y todavía no tienen
  // nodo: se crea ahora, con el nombre del evento, en el lugar del nodo desbloqueado de ese
  // árbol, y el evento queda apuntando a él (confirmar el evento confirma el nodo). El nodo no
  // lleva fecha planeada: el evento ya es la tarea del día, así no aparece dos veces.
  const materializingEventNodesRef = useRef(false);
  const materializePendingEventNodes = async () => {
    if (materializingEventNodesRef.current) return;
    materializingEventNodesRef.current = true;
    try {
      const res = await fetch(`/api/manual-today-tasks/pending-node-links?upTo=${getTodayStr()}`, { credentials: "include" });
      if (!res.ok) return;
      const pending: { id: string; title: string; linkedKind: "area" | "project" | null; linkedParentId: string | null }[] = await res.json();
      for (const event of pending) {
        if (!event.linkedKind || !event.linkedParentId) continue;
        const node = await addSkillInPlaceOfAvailable(event.linkedKind, event.linkedParentId, event.title);
        if (!node) continue;
        await fetch(`/api/manual-today-tasks/${event.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ linkedSkillId: node.id }),
        });
      }
    } catch (error) {
      console.error("Error creating nodes for linked events:", error);
    } finally {
      materializingEventNodesRef.current = false;
    }
  };

  useEffect(() => {
    if (isLoading) return;
    materializePendingEventNodes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  // Duplicating a node behaves exactly like adding a new node below it (same
  // eligibility rules, same insertion/status logic) - the only difference is that
  // the new node is pre-titled after the source node's name plus the next roman numeral,
  // and it carries over the source node's planned date/duration ("When exactly?"/"Time").
  const duplicateSkill = async (areaId: string, skill: Skill) => {
    await addSkillBelow(areaId, skill.id, getNextDuplicateTitle(skill.title), {
      plannedDate: skill.plannedDate,
      plannedDuration: skill.plannedDuration,
    });
  };

  const duplicateProjectSkill = async (projectId: string, skill: Skill) => {
    await addProjectSkillBelow(projectId, skill.id, getNextDuplicateTitle(skill.title), {
      plannedDate: skill.plannedDate,
      plannedDuration: skill.plannedDuration,
    });
  };

  const duplicateSubSkill = async (skill: Skill) => {
    if (!activeParentSkillId) return;
    await addSubSkillBelow(skill.id, getNextDuplicateTitle(skill.title), {
      plannedDate: skill.plannedDate,
      plannedDuration: skill.plannedDuration,
    });
  };

  // "Agregar nodo hermano": same insertion behavior as duplicate above, but the new node
  // is titled after the source node's name plus a "+1" counter instead of a roman numeral.
  const addSiblingSkill = async (areaId: string, skill: Skill) => {
    await addSkillBelow(areaId, skill.id, getNextSiblingTitle(skill.title), {
      plannedDate: skill.plannedDate,
      plannedDuration: skill.plannedDuration,
    });
  };

  const addSiblingProjectSkill = async (projectId: string, skill: Skill) => {
    await addProjectSkillBelow(projectId, skill.id, getNextSiblingTitle(skill.title), {
      plannedDate: skill.plannedDate,
      plannedDuration: skill.plannedDuration,
    });
  };

  const addSiblingSubSkill = async (skill: Skill) => {
    if (!activeParentSkillId) return;
    await addSubSkillBelow(skill.id, getNextSiblingTitle(skill.title), {
      plannedDate: skill.plannedDate,
      plannedDuration: skill.plannedDuration,
    });
  };

  // Auto-unlock logic for areas (also re-locks final nodes that shouldn't be available)
  useEffect(() => {
    if (isLoading || areas.length === 0) return;
    if (isReordering.current) return; // Skip auto-unlock during reorder

    const updatesToMake: Array<{ skillId: string; newStatus: SkillStatus }> = [];

    areas.forEach(area => {
      const skillsInLevel = new Map<number, typeof area.skills>();
      area.skills.forEach(skill => {
        if (!skillsInLevel.has(skill.level)) {
          skillsInLevel.set(skill.level, []);
        }
        skillsInLevel.get(skill.level)!.push(skill);
      });

      // Sort skills in each level by levelPosition (source of truth)
      skillsInLevel.forEach((skills) => {
        skills.sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
      });

      area.skills.forEach(skill => {
        if (skill.manualLock) return;
        if (skill.level > area.unlockedLevel) return;

        const levelSkills = skillsInLevel.get(skill.level) || [];
        
        // Skip first node of level
        // It's always mastered from server and should never be auto-processed
        const skillIndex = levelSkills.findIndex(s => s.id === skill.id);
        const isFirstNodeOfLevel = skill.levelPosition === 1 || skillIndex === 0;
        if (isFirstNodeOfLevel) return;

        // Final node semantics are explicit via isFinalNode
        const isFinalNodeByPosition = skill.isFinalNode === 1;

        // Find the previous skill by levelPosition in the same level
        const previousSkill = skillIndex > 0 ? levelSkills[skillIndex - 1] : null;
        const canUnlock = !previousSkill || previousSkill.status === "mastered";

        // Final nodes should only lock when immediate predecessor is not mastered
        if (skill.status === "available" && isFinalNodeByPosition && previousSkill && previousSkill.status !== "mastered") {
          updatesToMake.push({ skillId: skill.id, newStatus: "locked" });
          return;
        }

        // Re-lock non-first nodes that are "available" but previous node is not mastered
        if (skill.status === "available" && previousSkill && previousSkill.status !== "mastered") {
          updatesToMake.push({ skillId: skill.id, newStatus: "locked" });
          return;
        }

        if (skill.status !== "locked") return;

        // A skill can be unlocked if:
        // - It's the first skill in the level (no previous skill), OR
        // - The previous skill is mastered

        // Final nodes follow the same predecessor rule: previous node mastered => available.
        // Gated on unlockGateOpen so a node freshly unlocked by mastering its predecessor
        // doesn't become available until the "Quest updated!" pop-up has disappeared.
        if (canUnlock && unlockGateOpen) {
          updatesToMake.push({ skillId: skill.id, newStatus: "available" });
        }
      });
    });

    if (updatesToMake.length > 0) {
      Promise.all(
        updatesToMake.map(({ skillId, newStatus }) =>
          fetch(`/api/skills/${skillId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              newStatus === "available"
                ? { status: newStatus, fromSubtaskCompletion: true }
                : { status: newStatus }
            ),
          })
        )
      ).then((responses) => {
        const successfulUpdates = updatesToMake.filter((_, index) => responses[index]?.ok);
        setAreas(prev => prev.map(area => ({
          ...area,
          skills: area.skills.map(skill => {
            const update = successfulUpdates.find(u => u.skillId === skill.id);
            return update ? { ...skill, status: update.newStatus } : skill;
          })
        })));
      });
    }
  }, [areas, isLoading, isReordering, unlockGateOpen]);

  // Auto-unlock logic for projects (also re-locks nodes that shouldn't be available)
  useEffect(() => {
    if (isLoading || projects.length === 0) return;
    if (isReordering.current) return; // Skip auto-unlock during reorder

    const updatesToMake: Array<{ skillId: string; newStatus: SkillStatus }> = [];

    projects.forEach(project => {
      const skillsInLevel = new Map<number, typeof project.skills>();
      project.skills.forEach(skill => {
        if (!skillsInLevel.has(skill.level)) {
          skillsInLevel.set(skill.level, []);
        }
        skillsInLevel.get(skill.level)!.push(skill);
      });

      // Sort skills in each level by levelPosition (source of truth)
      skillsInLevel.forEach((skills) => {
        skills.sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
      });

      project.skills.forEach(skill => {
        if (skill.manualLock) return;
        if (skill.level > project.unlockedLevel) return;

        const levelSkills = skillsInLevel.get(skill.level) || [];
        
        // Skip first node of level
        // It's always mastered from server and should never be auto-processed
        const skillIndex = levelSkills.findIndex(s => s.id === skill.id);
        const isFirstNodeOfLevel = skill.levelPosition === 1 || skillIndex === 0;
        if (isFirstNodeOfLevel) return;

        // Final node semantics are explicit via isFinalNode
        const isFinalNodeByPosition = skill.isFinalNode === 1;

        // Find the previous skill by levelPosition in the same level
        const previousSkill = skillIndex > 0 ? levelSkills[skillIndex - 1] : null;
        const canUnlock = !previousSkill || previousSkill.status === "mastered";

        // Final nodes should only lock when immediate predecessor is not mastered
        if (skill.status === "available" && isFinalNodeByPosition && previousSkill && previousSkill.status !== "mastered") {
          updatesToMake.push({ skillId: skill.id, newStatus: "locked" });
          return;
        }

        // Re-lock non-first nodes that are "available" but previous node is not mastered
        if (skill.status === "available" && previousSkill && previousSkill.status !== "mastered") {
          updatesToMake.push({ skillId: skill.id, newStatus: "locked" });
          return;
        }

        if (skill.status !== "locked") return;

        // A skill can be unlocked if:
        // - It's the first skill in the level (no previous skill), OR
        // - The previous skill is mastered

        // Final nodes follow the same predecessor rule: previous node mastered => available.
        // Gated on unlockGateOpen so a node freshly unlocked by mastering its predecessor
        // doesn't become available until the "Quest updated!" pop-up has disappeared.
        if (canUnlock && unlockGateOpen) {
          updatesToMake.push({ skillId: skill.id, newStatus: "available" });
        }
      });
    });

    if (updatesToMake.length > 0) {
      Promise.all(
        updatesToMake.map(({ skillId, newStatus }) =>
          fetch(`/api/skills/${skillId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              newStatus === "available"
                ? { status: newStatus, fromSubtaskCompletion: true }
                : { status: newStatus }
            ),
          })
        )
      ).then((responses) => {
        const successfulUpdates = updatesToMake.filter((_, index) => responses[index]?.ok);
        setProjects(prev => prev.map(project => ({
          ...project,
          skills: project.skills.map(skill => {
            const update = successfulUpdates.find(u => u.skillId === skill.id);
            return update ? { ...skill, status: update.newStatus } : skill;
          })
        })));
      });
    }
  }, [projects, isLoading, unlockGateOpen]);

  // Auto-unlock logic for sub-skills
  useEffect(() => {
    if (subSkills.length === 0) return;
    if (isReordering.current) return; // Skip auto-unlock during reorder

    // If the parent skill (the node whose title leads into this sub-skill tree) is already
    // confirmed/mastered, its sub-skill tree is closed: nothing inside it should transition
    // from locked to available anymore, even for nodes added or reverted after the fact.
    const parentSkill = activeParentSkillId
      ? (activeArea?.skills.find(s => s.id === activeParentSkillId) ?? activeProject?.skills.find(s => s.id === activeParentSkillId))
      : undefined;
    const isParentConfirmed = parentSkill?.status === "mastered";

    const updatesToMake: Array<{ skillId: string; newStatus: SkillStatus }> = [];

    const skillsInLevel = new Map<number, typeof subSkills>();
    subSkills.forEach(skill => {
      if (!skillsInLevel.has(skill.level)) {
        skillsInLevel.set(skill.level, []);
      }
      skillsInLevel.get(skill.level)!.push(skill);
    });

    // Sort skills in each level by levelPosition (source of truth)
    skillsInLevel.forEach((skills) => {
      skills.sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
    });

    subSkills.forEach(skill => {
      if (skill.manualLock) return;

      const levelSkills = skillsInLevel.get(skill.level) || [];
      const skillIndex = levelSkills.findIndex(s => s.id === skill.id);
      
      // Skip first node of level
      // It's always mastered from server and should never be auto-processed
      const isFirstNodeOfLevel = skill.levelPosition === 1 || skillIndex === 0;
      if (isFirstNodeOfLevel) return;

      // Final node semantics are explicit via isFinalNode
      const isFinalNodeByPosition = skill.isFinalNode === 1;

      // Find the previous skill by levelPosition in the same level
      const previousSkill = skillIndex > 0 ? levelSkills[skillIndex - 1] : null;
      const canUnlock = !previousSkill || previousSkill.status === "mastered";

      // Final nodes should only lock when immediate predecessor is not mastered
      if (skill.status === "available" && isFinalNodeByPosition && previousSkill && previousSkill.status !== "mastered") {
        updatesToMake.push({ skillId: skill.id, newStatus: "locked" });
        return;
      }

      // Re-lock non-first nodes that are "available" but previous node is not mastered
      if (skill.status === "available" && previousSkill && previousSkill.status !== "mastered") {
        updatesToMake.push({ skillId: skill.id, newStatus: "locked" });
        return;
      }

      if (skill.status !== "locked") return;

      // A skill can be unlocked if:
      // - It's the first skill in the level (no previous skill), OR
      // - The previous skill is mastered

      // Final nodes follow the same predecessor rule: previous node mastered => available.
      // Gated on unlockGateOpen so a node freshly unlocked by mastering its predecessor
      // doesn't become available until the "Quest updated!" pop-up has disappeared.
      if (canUnlock && !isParentConfirmed && unlockGateOpen) {
        updatesToMake.push({ skillId: skill.id, newStatus: "available" });
      }
    });

    if (updatesToMake.length > 0) {
      Promise.all(
        updatesToMake.map(({ skillId, newStatus }) =>
          fetch(`/api/skills/${skillId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              newStatus === "available"
                ? { status: newStatus, fromSubtaskCompletion: true }
                : { status: newStatus }
            ),
          })
        )
      ).then((responses) => {
        const successfulUpdates = updatesToMake.filter((_, index) => responses[index]?.ok);
        setSubSkills(prev => prev.map(skill => {
          const update = successfulUpdates.find(u => u.skillId === skill.id);
          return update ? { ...skill, status: update.newStatus } : skill;
        }));
      });
    }
  }, [subSkills, unlockGateOpen]);

  // Auto-unlock parent skill when ALL subtasks are mastered
  useEffect(() => {
    if (!activeParentSkillId || subSkills.length === 0) return;
    if (isReordering.current) return; // Skip auto-unlock during reorder
    
    const allSubtasksMastered = subSkills.every(s => s.status === "mastered");
    
    if (allSubtasksMastered) {
      // Unlock the parent skill
      fetch(`/api/skills/${activeParentSkillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "available", fromSubtaskCompletion: true }),
      }).then(() => {
        // Update local state for areas
        setAreas(prev => prev.map(area => ({
          ...area,
          skills: area.skills.map(s => 
            s.id === activeParentSkillId ? { ...s, status: "available" as SkillStatus } : s
          )
        })));
        
        // Update local state for projects
        setProjects(prev => prev.map(project => ({
          ...project,
          skills: project.skills.map(s => 
            s.id === activeParentSkillId ? { ...s, status: "available" as SkillStatus } : s
          )
        })));
      }).catch(err => console.error("Error unlocking parent skill:", err));
    }
  }, [subSkills, activeParentSkillId]);

  const updateLevelSubtitle = async (areaId: string, level: number, subtitle: string, description?: string) => {
    const area = areas.find(a => a.id === areaId);
    if (!area) return;

    const updatedSubtitles = { ...area.levelSubtitles, [level.toString()]: subtitle };
    const updatedDescriptions = description !== undefined 
      ? { ...area.levelSubtitleDescriptions, [level.toString()]: description }
      : area.levelSubtitleDescriptions;
    
    try {
      await fetch(`/api/areas/${areaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          levelSubtitles: updatedSubtitles,
          ...(description !== undefined && { levelSubtitleDescriptions: updatedDescriptions })
        }),
      });

      setAreas(prev => prev.map(a => 
        a.id === areaId ? { ...a, levelSubtitles: updatedSubtitles, levelSubtitleDescriptions: updatedDescriptions } : a
      ));
    } catch (error) {
      console.error("Error updating level subtitle:", error);
    }
  };

  const updateProjectLevelSubtitle = async (projectId: string, level: number, subtitle: string, description?: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const updatedSubtitles = { ...project.levelSubtitles, [level.toString()]: subtitle };
    const updatedDescriptions = description !== undefined 
      ? { ...project.levelSubtitleDescriptions, [level.toString()]: description }
      : project.levelSubtitleDescriptions;
    
    try {
      await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          levelSubtitles: updatedSubtitles,
          ...(description !== undefined && { levelSubtitleDescriptions: updatedDescriptions })
        }),
      });

      setProjects(prev => prev.map(p => 
        p.id === projectId ? { ...p, levelSubtitles: updatedSubtitles, levelSubtitleDescriptions: updatedDescriptions } : p
      ));
    } catch (error) {
      console.error("Error updating project level subtitle:", error);
    }
  };

  const toggleFinalNode = async (areaId: string, skillId: string) => {
    console.log('[toggleFinalNode] called - areaId:', areaId, 'skillId:', skillId);
    
    const area = areas.find(a => a.id === areaId);
    console.log('[toggleFinalNode] area found:', area?.name, 'endOfAreaLevel:', area?.endOfAreaLevel);
    if (!area) {
      console.log('[toggleFinalNode] ERROR: area not found');
      return;
    }

    const skill = area.skills.find(s => s.id === skillId);
    console.log('[toggleFinalNode] skill found:', skill?.title, 'skill.level:', skill?.level);
    if (!skill) {
      console.log('[toggleFinalNode] ERROR: skill not found');
      return;
    }

    const isCurrentlyFinal = area.endOfAreaLevel === skill.level;
    console.log('[toggleFinalNode] isCurrentlyFinal:', isCurrentlyFinal, '(area.endOfAreaLevel === skill.level:', area.endOfAreaLevel, '===', skill.level, ')');

    try {
      if (isCurrentlyFinal) {
        // Deactivate: set endOfAreaLevel to null
        console.log('[toggleFinalNode] Deactivating final node for level', skill.level);
        const response = await fetch(`/api/areas/${areaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endOfAreaLevel: null }),
        });
        console.log('[toggleFinalNode] Deactivate response status:', response.status);
      } else {
        // Activate: set endOfAreaLevel to skill.level
        console.log('[toggleFinalNode] Activating final node for level', skill.level);
        const response = await fetch(`/api/areas/${areaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endOfAreaLevel: skill.level }),
        });
        console.log('[toggleFinalNode] Activate response status:', response.status);
      }
      
      // Refresh UI immediately
      console.log('[toggleFinalNode] Calling refreshAllAreas()...');
      await refreshAllAreas();
      console.log('[toggleFinalNode] ✓ refreshAllAreas() completed');
    } catch (error) {
      console.error("Error toggling final node:", error);
    }
  };

  const toggleProjectFinalNode = async (projectId: string, skillId: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const skill = project.skills.find(s => s.id === skillId);
    if (!skill) return;

    const isCurrentlyFinal = project.endOfAreaLevel === skill.level;

    try {
      if (isCurrentlyFinal) {
        // Deactivate: set endOfAreaLevel to null
        console.log('[toggleProjectFinalNode] Deactivating final node for level', skill.level);
        await fetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endOfAreaLevel: null }),
        });
      } else {
        // Activate: set endOfAreaLevel to skill.level
        console.log('[toggleProjectFinalNode] Activating final node for level', skill.level);
        await fetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endOfAreaLevel: skill.level }),
        });
      }
      
      // Refresh UI immediately
      await refreshAllAreas();
    } catch (error) {
      console.error("Error toggling project final node:", error);
    }
  };

  // Cumbre: marca el nivel del nodo como fin de un tramo. A diferencia de la estrella
  // (endOfAreaLevel) no termina el área/quest ni borra niveles: al confirmar su nodo final se
  // celebra "¡Cumbre alcanzada!" y se abre el nivel siguiente como siempre. Se guarda por nivel
  // (no en el nodo), así agregar nodos antes del final no le quita la marca al tramo.
  // Al marcarla se guarda también su nombre (title); al quitarla se borra el nombre.
  const toggleMilestoneFor = async (kind: "areas" | "projects", id: string, skillId: string, title?: string) => {
    const container = kind === "areas" ? areas.find(a => a.id === id) : projects.find(p => p.id === id);
    if (!container) return;
    const skill = container.skills.find(s => s.id === skillId);
    if (!skill) return;
    const current = container.milestoneLevels || [];
    const removing = current.includes(skill.level);
    const next = removing
      ? current.filter(l => l !== skill.level)
      : [...current, skill.level].sort((a, b) => a - b);
    const titles = { ...(container.milestoneTitles || {}) };
    if (removing) delete titles[skill.level];
    else if (title?.trim()) titles[skill.level] = title.trim();
    try {
      await fetch(`/api/${kind}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ milestoneLevels: next, milestoneTitles: titles }),
        credentials: "include",
      });
      await refreshAllAreas();
    } catch (error) {
      console.error("Error toggling milestone:", error);
    }
  };
  const toggleMilestone = (areaId: string, skillId: string, title?: string) => toggleMilestoneFor("areas", areaId, skillId, title);
  const toggleProjectMilestone = (projectId: string, skillId: string, title?: string) => toggleMilestoneFor("projects", projectId, skillId, title);

  const toggleSubSkillFinalNode = async (skillId: string) => {
    const skill = subSkills.find(s => s.id === skillId);
    if (!skill || !skill.parentSkillId) return;

    console.log('[toggleSubSkillFinalNode] called - skillId:', skillId, 'parentSkillId:', skill.parentSkillId);

    try {
      // For subskills, we update the parent skill's endOfAreaLevel
      const response = await fetch(`/api/skills/${skill.parentSkillId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endOfAreaLevel: skill.level }),
      });
      
      console.log('[toggleSubSkillFinalNode] response status:', response.status);
      
      // Refresh UI immediately
      console.log('[toggleSubSkillFinalNode] Calling refreshAllAreas()...');
      await refreshAllAreas();
      console.log('[toggleSubSkillFinalNode] ✓ refreshAllAreas() completed');
    } catch (error) {
      console.error("Error toggling sub-skill final node:", error);
    }
  };

  // Move skill to another level (with replacement node)
  const moveSkillToLevel = async (areaId: string, skillId: string, targetLevel: number) => {
    try {
      const area = areas.find(a => a.id === areaId);
      if (!area) return;

      const skill = area.skills.find(s => s.id === skillId);
      if (!skill || skill.level >= targetLevel) return;

      const response = await fetch(`/api/skills/${skillId}/move`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetLevel,
          parentType: "area",
          parentId: areaId
        }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json();
        console.error("Error moving skill:", error);
        return;
      }

      // After successful move, refresh entire area from server to ensure consistency
      console.log("[moveSkillToLevel] Move complete, refreshing area from server...");
      await refreshAllAreas();
    } catch (error) {
      console.error("Error moving skill to level:", error);
    }
  };

  // Change a skill's level from the Skill Designer's node edit dialog. Unlike
  // moveSkillToLevel above (forward-only, always lands locked), this carries the
  // node's confirmation state across the move: mastered nodes stay mastered and
  // land first in the target level; everything else (including the currently
  // unlocked/"available" node) lands locked at the end of the target level.
  const changeSkillLevel = async (areaId: string, skillId: string, targetLevel: number): Promise<boolean> => {
    try {
      const response = await fetch(`/api/skills/${skillId}/change-level`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetLevel,
          parentType: "area",
          parentId: areaId
        }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json();
        console.error("Error changing skill level:", error);
        return false;
      }

      // Moving the unlocked level's last pending node out completes that level, and the
      // server opens the next one (openedLevel) - celebrate it like a regular level-up.
      const { openedLevel } = await response.json().catch(() => ({}));
      await refreshAllAreas();
      if (openedLevel) triggerLevelUpBanner();
      return true;
    } catch (error) {
      console.error("Error changing skill level:", error);
      return false;
    }
  };

  // Swap the entire contents (all nodes + subtitle/description) of two levels in an area.
  // Used by the Skill Designer to reorder future/blocked levels — both levels must already
  // have real skill data and never be behind the currently unlocked level. The unlocked
  // level itself may only be swapped while it has no progress yet (isLevelWithoutProgress);
  // in that case both groups get their statuses reset to the fresh-level shape.
  const swapAreaLevels = async (areaId: string, levelA: number, levelB: number) => {
    if (levelA === levelB) return;
    const area = areas.find(a => a.id === areaId);
    if (!area) return;
    if (levelA < area.unlockedLevel || levelB < area.unlockedLevel) return;
    const touchesUnlocked = levelA === area.unlockedLevel || levelB === area.unlockedLevel;
    if (touchesUnlocked && !isLevelWithoutProgress(area.skills, area.unlockedLevel)) return;

    const skillsA = area.skills.filter(s => s.level === levelA);
    const skillsB = area.skills.filter(s => s.level === levelB);
    if (skillsA.length === 0 || skillsB.length === 0) return;

    const yUpdates = computeLevelSwapYUpdates(skillsA, levelA, skillsB, levelB);
    const statusUpdates = touchesUnlocked
      ? new Map([...computeFreshLevelStatuses(skillsA), ...computeFreshLevelStatuses(skillsB)])
      : null;

    try {
      await Promise.all([
        ...skillsA.map(s => fetch(`/api/skills/${s.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: levelB, y: yUpdates.get(s.id), ...statusPatch(s, statusUpdates) }),
          credentials: "include",
        })),
        ...skillsB.map(s => fetch(`/api/skills/${s.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: levelA, y: yUpdates.get(s.id), ...statusPatch(s, statusUpdates) }),
          credentials: "include",
        })),
      ]);

      const updatedSubtitles = { ...area.levelSubtitles };
      const updatedDescriptions = { ...area.levelSubtitleDescriptions };
      const [subA, subB] = [updatedSubtitles[levelA] ?? "", updatedSubtitles[levelB] ?? ""];
      const [descA, descB] = [updatedDescriptions[levelA] ?? "", updatedDescriptions[levelB] ?? ""];
      updatedSubtitles[levelA] = subB;
      updatedSubtitles[levelB] = subA;
      updatedDescriptions[levelA] = descB;
      updatedDescriptions[levelB] = descA;

      // La cumbre viaja con su nivel, igual que el subtítulo.
      const swappedMilestones = (area.milestoneLevels || []).map(l => (l === levelA ? levelB : l === levelB ? levelA : l));
      const swappedMilestoneTitles = { ...(area.milestoneTitles || {}) };
      const [titleA, titleB] = [swappedMilestoneTitles[levelA], swappedMilestoneTitles[levelB]];
      delete swappedMilestoneTitles[levelA];
      delete swappedMilestoneTitles[levelB];
      if (titleB) swappedMilestoneTitles[levelA] = titleB;
      if (titleA) swappedMilestoneTitles[levelB] = titleA;
      await fetch(`/api/areas/${areaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ levelSubtitles: updatedSubtitles, levelSubtitleDescriptions: updatedDescriptions, milestoneLevels: swappedMilestones, milestoneTitles: swappedMilestoneTitles }),
        credentials: "include",
      });

      await refreshAllAreas();
    } catch (error) {
      console.error("Error swapping area levels:", error);
    }
  };

  // Manually stage one more blocked level ahead of whatever is already generated, for when
  // the Skill Designer needs more than the usual 3-levels-ahead look-ahead window. Reuses
  // the same /generate-level endpoint the normal level-up flow uses, so nextLevelToAssign
  // stays consistent and the level-up auto-generation later correctly skips levels that
  // already exist (see isOpeningNewLevel handling in toggleSkillStatus).
  const addExtraAreaLevel = async (areaId: string): Promise<boolean> => {
    const area = areas.find(a => a.id === areaId);
    if (!area) return false;

    const maxLevel = area.skills.length > 0 ? Math.max(...area.skills.map(s => s.level)) : area.unlockedLevel;
    const newLevel = maxLevel + 1;

    try {
      const response = await fetch(`/api/areas/${areaId}/generate-level`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // force: true bypasses the "max 3 levels ahead" cap - this button exists
        // specifically to let the user deliberately stage more than that.
        body: JSON.stringify({ level: newLevel, force: true }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        console.error("Error adding extra area level:", error);
        return false;
      }

      await refreshAllAreas();
      return true;
    } catch (error) {
      console.error("Error adding extra area level:", error);
      return false;
    }
  };

  // Delete an entire blocked/future level (all its nodes) from the Skill Designer, closing
  // the numbering gap by shifting every later level down by one - same "reajustar los
  // siguientes" convention used when a single node is deleted. Restricted to levels still
  // ahead of the currently unlocked level, so live progression is never touched.
  const deleteAreaLevel = async (areaId: string, level: number) => {
    const area = areas.find(a => a.id === areaId);
    if (!area) return;
    if (level <= area.unlockedLevel) return;

    const skillsToDelete = area.skills.filter(s => s.level === level);
    if (skillsToDelete.length === 0) return;
    const skillsToShift = area.skills.filter(s => s.level > level);

    try {
      await Promise.all([
        ...skillsToDelete.map(s => fetch(`/api/skills/${s.id}`, { method: "DELETE", credentials: "include" })),
        ...skillsToShift.map(s => fetch(`/api/skills/${s.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: s.level - 1 }),
          credentials: "include",
        })),
      ]);

      // Rebuild subtitles/descriptions, dropping the deleted level and shifting later ones down
      const maxLevelBefore = Math.max(...area.skills.map(s => s.level));
      const newSubtitles: Record<string, string> = {};
      const newDescriptions: Record<string, string> = {};
      for (let l = 1; l <= maxLevelBefore; l++) {
        if (l === level) continue;
        const newKey = l > level ? l - 1 : l;
        const oldSub = area.levelSubtitles?.[l];
        const oldDesc = area.levelSubtitleDescriptions?.[l];
        if (oldSub) newSubtitles[newKey] = oldSub;
        if (oldDesc) newDescriptions[newKey] = oldDesc;
      }

      const patchBody: Record<string, unknown> = {
        levelSubtitles: newSubtitles,
        levelSubtitleDescriptions: newDescriptions,
        nextLevelToAssign: Math.max(area.unlockedLevel + 1, area.nextLevelToAssign - 1),
      };
      if (area.endOfAreaLevel && area.endOfAreaLevel > level) {
        patchBody.endOfAreaLevel = area.endOfAreaLevel - 1;
      }
      if ((area.milestoneLevels || []).length > 0) {
        patchBody.milestoneLevels = (area.milestoneLevels || []).filter(l => l !== level).map(l => (l > level ? l - 1 : l));
        const shiftedTitles: Record<string, string> = {};
        for (const [k, t] of Object.entries(area.milestoneTitles || {})) {
          const l = Number(k);
          if (l !== level && t) shiftedTitles[l > level ? l - 1 : l] = t;
        }
        patchBody.milestoneTitles = shiftedTitles;
      }

      await fetch(`/api/areas/${areaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
        credentials: "include",
      });

      await refreshAllAreas();
    } catch (error) {
      console.error("Error deleting area level:", error);
    }
  };

  // Reorder skill within the same level (swap with adjacent)
  const reorderSkillWithinLevel = async (areaId: string, skillId: string, direction: "up" | "down") => {
    try {
      const area = areas.find(a => a.id === areaId);
      if (!area) return;

      const skill = area.skills.find(s => s.id === skillId);
      if (!skill) return;

      // Mark reordering in progress to prevent auto-unlock effects
      isReordering.current = true;
      console.log("[reorderSkillWithinLevel] Starting reorder, isReordering set to true");

      // Find neighbor and available node before swap
      const sameLevelSkills = area.skills
        .filter(s => s.level === skill.level)
        .sort((a, b) => a.y - b.y);
      
      const currentIndex = sameLevelSkills.findIndex(s => s.id === skillId);
      const neighborIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
      
      if (neighborIndex < 0 || neighborIndex >= sameLevelSkills.length) {
        isReordering.current = false;
        return;
      }

      const neighbor = sameLevelSkills[neighborIndex];
      const availableNodeBefore = sameLevelSkills.find(s => s.status === "available");

      const response = await fetch(`/api/skills/${skillId}/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction,
          parentType: "area",
          parentId: areaId,
          currentLevel: skill.level
        }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json();
        console.error("Error reordering skill:", error);
        isReordering.current = false;
        return;
      }

      // Update local state with swapped positions and statuses
      setAreas(prev => prev.map(a => {
        if (a.id !== areaId) return a;
        
        return {
          ...a,
          skills: a.skills.map(s => {
            let updated = { ...s };
            
            if (s.id === skillId) {
              // Swap levelPosition and y with neighbor
              updated.levelPosition = neighbor.levelPosition;
              updated.y = neighbor.y;
              
              // Update status: if moved away from available position, become locked
              if (availableNodeBefore && s.id === availableNodeBefore.id && neighbor.levelPosition !== availableNodeBefore.levelPosition) {
                updated.status = "locked";
              }
              // If moved to available position, become available
              else if (availableNodeBefore && neighbor.levelPosition === availableNodeBefore.levelPosition) {
                updated.status = "available";
              }
            } else if (s.id === neighbor.id) {
              // Swap levelPosition and y with current skill
              updated.levelPosition = skill.levelPosition;
              updated.y = skill.y;
              
              // Update status: if moved away from available position, become locked
              if (availableNodeBefore && s.id === availableNodeBefore.id && skill.levelPosition !== availableNodeBefore.levelPosition) {
                updated.status = "locked";
              }
              // If moved to available position, become available
              else if (availableNodeBefore && skill.levelPosition === availableNodeBefore.levelPosition) {
                updated.status = "available";
              }
            }
            
            return updated;
          })
        };
      }));

      // Mark reordering complete to allow auto-unlock effects again
      isReordering.current = false;
      console.log("[reorderSkillWithinLevel] Reorder complete, local state updated");
      
      // Fetch fresh data from backend to ensure all recalculated values (status, opacity) are correct
      await refreshAllAreas();
    } catch (error) {
      console.error("Error reordering skill within level:", error);
      isReordering.current = false;
    }
  };

  // Move project skill to another level (with replacement node)
  const moveProjectSkillToLevel = async (projectId: string, skillId: string, targetLevel: number) => {
    try {
      const project = projects.find(p => p.id === projectId);
      if (!project) return;

      const skill = project.skills.find(s => s.id === skillId);
      if (!skill || skill.level >= targetLevel) return;

      const response = await fetch(`/api/skills/${skillId}/move`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetLevel,
          parentType: "project",
          parentId: projectId
        }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json();
        console.error("Error moving project skill:", error);
        return;
      }

      // After successful move, refresh entire projects from server to ensure consistency
      console.log("[moveProjectSkillToLevel] Move complete, refreshing projects from server...");
      await refreshAllProjects();
    } catch (error) {
      console.error("Error moving project skill to level:", error);
    }
  };

  // Project counterpart of changeSkillLevel above — same confirmation-carrying rules.
  const changeProjectSkillLevel = async (projectId: string, skillId: string, targetLevel: number): Promise<boolean> => {
    try {
      const response = await fetch(`/api/skills/${skillId}/change-level`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetLevel,
          parentType: "project",
          parentId: projectId
        }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json();
        console.error("Error changing project skill level:", error);
        return false;
      }

      const { openedLevel } = await response.json().catch(() => ({}));
      await refreshAllProjects();
      if (openedLevel) triggerLevelUpBanner();
      return true;
    } catch (error) {
      console.error("Error changing project skill level:", error);
      return false;
    }
  };

  // Swap the entire contents (all nodes + subtitle/description) of two levels in a project.
  // Same rules as swapAreaLevels: both levels must already have real skill data, never be
  // behind the unlocked level, and the unlocked level only swaps while it has no progress.
  const swapProjectLevels = async (projectId: string, levelA: number, levelB: number) => {
    if (levelA === levelB) return;
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    if (levelA < project.unlockedLevel || levelB < project.unlockedLevel) return;
    const touchesUnlocked = levelA === project.unlockedLevel || levelB === project.unlockedLevel;
    if (touchesUnlocked && !isLevelWithoutProgress(project.skills, project.unlockedLevel)) return;

    const skillsA = project.skills.filter(s => s.level === levelA);
    const skillsB = project.skills.filter(s => s.level === levelB);
    if (skillsA.length === 0 || skillsB.length === 0) return;

    const yUpdates = computeLevelSwapYUpdates(skillsA, levelA, skillsB, levelB);
    const statusUpdates = touchesUnlocked
      ? new Map([...computeFreshLevelStatuses(skillsA), ...computeFreshLevelStatuses(skillsB)])
      : null;

    try {
      await Promise.all([
        ...skillsA.map(s => fetch(`/api/skills/${s.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: levelB, y: yUpdates.get(s.id), ...statusPatch(s, statusUpdates) }),
          credentials: "include",
        })),
        ...skillsB.map(s => fetch(`/api/skills/${s.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: levelA, y: yUpdates.get(s.id), ...statusPatch(s, statusUpdates) }),
          credentials: "include",
        })),
      ]);

      const updatedSubtitles = { ...project.levelSubtitles };
      const updatedDescriptions = { ...project.levelSubtitleDescriptions };
      const [subA, subB] = [updatedSubtitles[levelA] ?? "", updatedSubtitles[levelB] ?? ""];
      const [descA, descB] = [updatedDescriptions[levelA] ?? "", updatedDescriptions[levelB] ?? ""];
      updatedSubtitles[levelA] = subB;
      updatedSubtitles[levelB] = subA;
      updatedDescriptions[levelA] = descB;
      updatedDescriptions[levelB] = descA;

      // La cumbre viaja con su nivel, igual que el subtítulo.
      const swappedMilestones = (project.milestoneLevels || []).map(l => (l === levelA ? levelB : l === levelB ? levelA : l));
      const swappedMilestoneTitles = { ...(project.milestoneTitles || {}) };
      const [titleA, titleB] = [swappedMilestoneTitles[levelA], swappedMilestoneTitles[levelB]];
      delete swappedMilestoneTitles[levelA];
      delete swappedMilestoneTitles[levelB];
      if (titleB) swappedMilestoneTitles[levelA] = titleB;
      if (titleA) swappedMilestoneTitles[levelB] = titleA;
      await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ levelSubtitles: updatedSubtitles, levelSubtitleDescriptions: updatedDescriptions, milestoneLevels: swappedMilestones, milestoneTitles: swappedMilestoneTitles }),
        credentials: "include",
      });

      await refreshAllProjects();
    } catch (error) {
      console.error("Error swapping project levels:", error);
    }
  };

  // Same as addExtraAreaLevel but for projects.
  const addExtraProjectLevel = async (projectId: string): Promise<boolean> => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return false;

    const maxLevel = project.skills.length > 0 ? Math.max(...project.skills.map(s => s.level)) : project.unlockedLevel;
    const newLevel = maxLevel + 1;

    try {
      const response = await fetch(`/api/projects/${projectId}/generate-level`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // force: true bypasses the "max 3 levels ahead" cap - this button exists
        // specifically to let the user deliberately stage more than that.
        body: JSON.stringify({ level: newLevel, force: true }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        console.error("Error adding extra project level:", error);
        return false;
      }

      await refreshAllProjects();
      return true;
    } catch (error) {
      console.error("Error adding extra project level:", error);
      return false;
    }
  };

  // Same as deleteAreaLevel but for projects.
  const deleteProjectLevel = async (projectId: string, level: number) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    if (level <= project.unlockedLevel) return;

    const skillsToDelete = project.skills.filter(s => s.level === level);
    if (skillsToDelete.length === 0) return;
    const skillsToShift = project.skills.filter(s => s.level > level);

    try {
      await Promise.all([
        ...skillsToDelete.map(s => fetch(`/api/skills/${s.id}`, { method: "DELETE", credentials: "include" })),
        ...skillsToShift.map(s => fetch(`/api/skills/${s.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ level: s.level - 1 }),
          credentials: "include",
        })),
      ]);

      const maxLevelBefore = Math.max(...project.skills.map(s => s.level));
      const newSubtitles: Record<string, string> = {};
      const newDescriptions: Record<string, string> = {};
      for (let l = 1; l <= maxLevelBefore; l++) {
        if (l === level) continue;
        const newKey = l > level ? l - 1 : l;
        const oldSub = project.levelSubtitles?.[l];
        const oldDesc = project.levelSubtitleDescriptions?.[l];
        if (oldSub) newSubtitles[newKey] = oldSub;
        if (oldDesc) newDescriptions[newKey] = oldDesc;
      }

      const patchBody: Record<string, unknown> = {
        levelSubtitles: newSubtitles,
        levelSubtitleDescriptions: newDescriptions,
        nextLevelToAssign: Math.max(project.unlockedLevel + 1, project.nextLevelToAssign - 1),
      };
      if (project.endOfAreaLevel && project.endOfAreaLevel > level) {
        patchBody.endOfAreaLevel = project.endOfAreaLevel - 1;
      }
      if ((project.milestoneLevels || []).length > 0) {
        patchBody.milestoneLevels = (project.milestoneLevels || []).filter(l => l !== level).map(l => (l > level ? l - 1 : l));
        const shiftedTitles: Record<string, string> = {};
        for (const [k, t] of Object.entries(project.milestoneTitles || {})) {
          const l = Number(k);
          if (l !== level && t) shiftedTitles[l > level ? l - 1 : l] = t;
        }
        patchBody.milestoneTitles = shiftedTitles;
      }

      await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
        credentials: "include",
      });

      await refreshAllProjects();
    } catch (error) {
      console.error("Error deleting project level:", error);
    }
  };

  // Reorder project skill within the same level (swap with adjacent)
  const reorderProjectSkillWithinLevel = async (projectId: string, skillId: string, direction: "up" | "down") => {
    try {
      const project = projects.find(p => p.id === projectId);
      if (!project) return;

      const skill = project.skills.find(s => s.id === skillId);
      if (!skill) return;

      // Mark reordering in progress to prevent auto-unlock effects
      isReordering.current = true;
      console.log("[reorderProjectSkillWithinLevel] Starting reorder, isReordering set to true");

      // Find neighbor and available node before swap
      const sameLevelSkills = project.skills
        .filter(s => s.level === skill.level)
        .sort((a, b) => a.y - b.y);
      
      const currentIndex = sameLevelSkills.findIndex(s => s.id === skillId);
      const neighborIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
      
      if (neighborIndex < 0 || neighborIndex >= sameLevelSkills.length) {
        isReordering.current = false;
        return;
      }

      const neighbor = sameLevelSkills[neighborIndex];
      const availableNodeBefore = sameLevelSkills.find(s => s.status === "available");

      const response = await fetch(`/api/skills/${skillId}/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction,
          parentType: "project",
          parentId: projectId,
          currentLevel: skill.level
        }),
        credentials: "include",
      });

      if (!response.ok) {
        const error = await response.json();
        console.error("Error reordering project skill:", error);
        isReordering.current = false;
        return;
      }

      // Update local state with swapped positions and statuses
      setProjects(prev => prev.map(p => {
        if (p.id !== projectId) return p;
        
        return {
          ...p,
          skills: p.skills.map(s => {
            let updated = { ...s };
            
            if (s.id === skillId) {
              // Swap levelPosition and y with neighbor
              updated.levelPosition = neighbor.levelPosition;
              updated.y = neighbor.y;
              
              // Update status: if moved away from available position, become locked
              if (availableNodeBefore && s.id === availableNodeBefore.id && neighbor.levelPosition !== availableNodeBefore.levelPosition) {
                updated.status = "locked";
              }
              // If moved to available position, become available
              else if (availableNodeBefore && neighbor.levelPosition === availableNodeBefore.levelPosition) {
                updated.status = "available";
              }
            } else if (s.id === neighbor.id) {
              // Swap levelPosition and y with current skill
              updated.levelPosition = skill.levelPosition;
              updated.y = skill.y;
              
              // Update status: if moved away from available position, become locked
              if (availableNodeBefore && s.id === availableNodeBefore.id && skill.levelPosition !== availableNodeBefore.levelPosition) {
                updated.status = "locked";
              }
              // If moved to available position, become available
              else if (availableNodeBefore && skill.levelPosition === availableNodeBefore.levelPosition) {
                updated.status = "available";
              }
            }
            
            return updated;
          })
        };
      }));

      // Mark reordering complete to allow auto-unlock effects again
      isReordering.current = false;
      console.log("[reorderProjectSkillWithinLevel] Reorder complete, local state updated");
    } catch (error) {
      console.error("Error reordering project skill within level:", error);
      isReordering.current = false;
    }
  };

  // Global Skills functions
  const getGlobalSkillsForArea = (areaId: string): GlobalSkill[] => {
    const areaSkills = globalSkills.filter(s => s.areaId === areaId && !s.parentSkillId);
    const areaSkillIds = new Set(areaSkills.map(s => s.id));
    const subSkillsOfArea = globalSkills.filter(s => s.parentSkillId && areaSkillIds.has(s.parentSkillId));
    const areaUnlockedLevel = areas.find(a => a.id === areaId)?.unlockedLevel;
    const scopedSkills = [...areaSkills, ...subSkillsOfArea];

    if (!areaUnlockedLevel || areaUnlockedLevel < 1) {
      return scopedSkills;
    }

    return scopedSkills.map((skill) => ({
      ...skill,
      level: Math.min(Math.max(1, skill.level || 1), areaUnlockedLevel),
    }));
  };

  const getGlobalSkillsForProject = (projectId: string): GlobalSkill[] => {
    const projectSkills = globalSkills.filter(s => s.projectId === projectId && !s.parentSkillId);
    const projectSkillIds = new Set(projectSkills.map(s => s.id));
    const subSkillsOfProject = globalSkills.filter(s => s.parentSkillId && projectSkillIds.has(s.parentSkillId));
    const projectUnlockedLevel = projects.find(p => p.id === projectId)?.unlockedLevel;
    const scopedSkills = [...projectSkills, ...subSkillsOfProject];

    if (!projectUnlockedLevel || projectUnlockedLevel < 1) {
      return scopedSkills;
    }

    return scopedSkills.map((skill) => ({
      ...skill,
      level: Math.min(Math.max(1, skill.level || 1), projectUnlockedLevel),
    }));
  };

  const getSubSkillsOf = (parentSkillId: string): GlobalSkill[] => {
    return globalSkills.filter(s => s.parentSkillId === parentSkillId);
  };

  const refetchGlobalSkills = async () => {
    try {
      setGlobalSkillsLoading(true);
      const response = await fetch("/api/global-skills", { credentials: "include" });
      const data = await response.json();
      if (Array.isArray(data)) {
        setGlobalSkills(data);
      }
    } catch (error) {
      console.error("Error refetching global skills:", error);
    } finally {
      setGlobalSkillsLoading(false);
    }
  };

  // `skipRefresh` is used right after confirming a node whose next-node reveal (or, for the
  // final node of a level, whose new-level reveal) is being deliberately held back -- the
  // refresh this function normally does at the end pulls the ENTIRE area/project fresh from
  // the server, skills included, which would blow right through that gating and reveal
  // everything early. The XP delta itself is still saved server-side immediately either way;
  // only the client picking it up is deferred, to whatever later refresh the caller already
  // has scheduled for the right moment (see toggleSkillStatus/toggleProjectSkillStatus).
  const addAreaXp = async (areaOrProjectId: string, isProject: boolean, delta = 1, skipRefresh = false): Promise<boolean> => {
    try {
      const endpoint = isProject
        ? `/api/projects/${areaOrProjectId}/xp`
        : `/api/areas/${areaOrProjectId}/xp`;

      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delta }),
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(`Failed to update ${isProject ? "project" : "area"} XP`);
      }

      if (!skipRefresh) {
        if (isProject) {
          await refreshAllProjects();
        } else {
          await refreshAllAreas();
        }
      }
      return true;
    } catch (error) {
      console.error("Error updating area/project XP:", error);
      return false;
    }
  };

  const createGlobalSkill = async (
    name: string, 
    areaId?: string, 
    projectId?: string, 
    parentSkillId?: string
  ): Promise<GlobalSkill | null> => {
    console.log('[createGlobalSkill] Creating skill:', name, 'areaId:', areaId, 'projectId:', projectId);
    try {
      const response = await fetch("/api/global-skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, areaId, projectId, parentSkillId }),
        credentials: "include",
      });
      if (!response.ok) {
        const error = await response.json();
        console.error("Error creating global skill:", error);
        return null;
      }
      const newSkill = await response.json();
      console.log('[createGlobalSkill] Created skill:', newSkill);
      setGlobalSkills(prev => [...prev, newSkill]);
      // Dispatch event to notify other components
      window.dispatchEvent(new Event('globalSkillCreated'));
      return newSkill;
    } catch (error) {
      console.error("Error creating global skill:", error);
      return null;
    }
  };

  const updateGlobalSkillName = async (id: string, name: string): Promise<GlobalSkill | null> => {
    try {
      const response = await fetch(`/api/global-skills/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
        credentials: "include",
      });
      if (!response.ok) return null;
      const updated = await response.json();
      setGlobalSkills(prev => prev.map(s => s.id === id ? updated : s));
      return updated;
    } catch (error) {
      console.error("Error updating global skill:", error);
      return null;
    }
  };

  const addXpToGlobalSkill = async (id: string, xpAmount: number): Promise<GlobalSkill | null> => {
    try {
      const response = await fetch(`/api/global-skills/${id}/add-xp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xpAmount }),
        credentials: "include",
      });
      if (!response.ok) return null;
      const updated = await response.json();
      // Refetch all skills to get updated parent XP too
      await refetchGlobalSkills();
      return updated;
    } catch (error) {
      console.error("Error adding XP to global skill:", error);
      return null;
    }
  };

  const deleteGlobalSkill = async (id: string): Promise<void> => {
    try {
      const deleteResponse = await fetch(`/api/global-skills/${id}`, { method: "DELETE", credentials: "include" });
      if (!deleteResponse.ok) {
        const errorData = await deleteResponse.json().catch(() => ({}));
        throw new Error(errorData.message || `Error al eliminar global skill: ${deleteResponse.status}`);
      }
      // Remove skill and its children from state
      setGlobalSkills(prev => prev.filter(s => s.id !== id && s.parentSkillId !== id));
    } catch (error) {
      console.error("Error deleting global skill:", error);
      alert(`Error al eliminar global skill: ${error instanceof Error ? error.message : "Error desconocido"}`);
    }
  };

  return (
    <SkillTreeContext.Provider value={{ 
      areas, 
      activeAreaId, 
      setActiveAreaId: handleSetActiveAreaId, 
      toggleSkillStatus,
      toggleProjectSkillStatus,
      addSkill,
      updateSkill,
      deleteSkill,
      toggleLock,
      moveSkill,
      updateProjectSkill,
      deleteProjectSkill,
      toggleProjectLock,
      moveProjectSkill,
      createArea,
      deleteArea,
      archiveArea,
      unarchiveArea,
      updateAreaDetails,
      archivedAreas,
      loadArchivedAreas,
      activeArea,
      isLoading,
      projects,
      mainQuests,
      activeProjectId,
      setActiveProjectId: handleSetActiveProjectId,
      activeProject,
      createProject,
      deleteProject,
      archiveProject,
      unarchiveProject,
      updateProjectDetails,
      setQuestUpcoming,
      archivedProjects,
      archivedMainQuests,
      loadArchivedProjects,
      activeParentSkillId,
      parentSkillStack,
      subSkills,
      enterSubSkillTree,
      exitSubSkillTree,
      refreshSubSkills,
      toggleSubSkillStatus,
      updateSubSkill,
      deleteSubSkill,
      deleteSubSkillTree,
      toggleSubSkillLock,
      moveSubSkill,
      addSkillBelow,
      addSkillInPlaceOfAvailable,
      addSkillInFirstUnnamed,
      addSideQuestNode,
      materializePendingEventNodes,
      refreshSkillTrees: async () => { await Promise.all([refreshAllAreas(), refreshAllProjects()]); },
      addProjectSkillBelow,
      addSubSkillBelow,
      moveSkillToLevel,
      changeSkillLevel,
      reorderSkillWithinLevel,
      swapAreaLevels,
      addExtraAreaLevel,
      deleteAreaLevel,
      moveProjectSkillToLevel,
      changeProjectSkillLevel,
      reorderProjectSkillWithinLevel,
      swapProjectLevels,
      addExtraProjectLevel,
      deleteProjectLevel,
      duplicateSkill,
      duplicateProjectSkill,
      duplicateSubSkill,
      addSiblingSkill,
      addSiblingProjectSkill,
      addSiblingSubSkill,
      updateLevelSubtitle,
      updateProjectLevelSubtitle,
      toggleFinalNode,
      toggleProjectFinalNode,
      toggleMilestone,
      toggleProjectMilestone,
      toggleSubSkillFinalNode,
      showCompleted,
      questCompletedCelebration,
      questCelebrationText,
      showQuestUpdatedPopup,
      hideQuestUpdatedPopup,
      sideQuests,
      archivedSideQuests,
      createSideQuest,
      emergentQuests,
      archivedEmergentQuests,
      createEmergentQuest,
      experienceQuests,
      archivedExperienceQuests,
      createExperienceQuest,
      // Global Skills
      globalSkills,
      globalSkillsLoading,
      getGlobalSkillsForArea,
      getGlobalSkillsForProject,
      getSubSkillsOf,
      createGlobalSkill,
      updateGlobalSkillName,
      addXpToGlobalSkill,
      addAreaXp,
      deleteGlobalSkill,
      refetchGlobalSkills
    }}>
      {children}
    </SkillTreeContext.Provider>
  );
}

/**
 * Calculate the rolling 5-level window for the Skill Designer.
 * Window shows: [active-1, active, active+1, active+2, active+3]
 * At end-of-area with fewer than 5 levels, shows last 5 available levels.
 * 
 * @param unlockedLevel The currently unlocked (active) level
 * @param nextLevelToAssign The next level to create (max level + 1)
 * @param endOfAreaLevel If set, marks the last available level (no more generation)
 * @returns Array of level numbers to display in the window
 */
/**
 * Calculates which levels should be displayed in the Designer accordion
 * Returns a 5-level window centered on the unlocked level
 * 
 * @param unlockedLevel The current playable level (what user has achieved)
 * @param nextLevelToAssign The next level number to create (max level + 1)
 * @param endOfAreaLevel Optional cap on the maximum level for this area
 * 
 * The window never goes past maxLevel (the last level with generated skills), so the
 * last row is always the real last level - the one carrying the "+" (add level) button.
 * endOfAreaLevel, when set, caps it further.
 * 
 * Example: unlockedLevel=6, nextLevelToAssign=9, maxLevel=6
 *   -> Window = [2, 3, 4, 5, 6] (no empty rows 7-9)
 */
export function calculateDesignerLevelWindow(
  unlockedLevel: number,
  nextLevelToAssign: number,
  endOfAreaLevel?: number,
  maxLevel?: number
): number[] {
  // Determine the maximum level visible in Designer
  // Consistent with SkillDesigner visibility: endOfAreaLevel ?? (nextLevelToAssign + 2)
  // maxLevel (the highest level that actually has generated skill data, e.g. after manually
  // staging extra levels ahead via the Designer's "+" button) must never be hidden by a
  // nextLevelToAssign value that undershoots it - otherwise that level's row (and its action
  // icons, like the "add next level" button that only lives on the last generated level)
  // silently stops rendering.
  //
  // It must also never run PAST maxLevel: rows beyond the last generated level are just inert
  // "Asigná un paso" placeholders, and when they render (e.g. after deleting levels ahead, which
  // leaves nextLevelToAssign/unlockedLevel+3 pointing past the real data) they push the real last
  // level - the only row with the "+" button - out of the last slot, so no new level can be added.
  const hasGeneratedLevels = maxLevel !== undefined && Number.isFinite(maxLevel) && maxLevel > 0;
  const maxLevelInDesigner = hasGeneratedLevels
    ? (endOfAreaLevel ? Math.min(endOfAreaLevel, maxLevel!) : maxLevel!)
    : endOfAreaLevel ?? (nextLevelToAssign + 2);

  // Calculate the ideal window: [unlockedLevel-1, unlockedLevel, unlockedLevel+1, unlockedLevel+2, unlockedLevel+3]
  let windowStart = Math.max(1, unlockedLevel - 1);
  let windowEnd = Math.max(unlockedLevel + 3, hasGeneratedLevels ? maxLevel! : 0);

  // If total available levels < 5, adjust to show last 5 or all available
  const totalAvailable = maxLevelInDesigner;
  if (totalAvailable < 5) {
    // Show all available levels if less than 5
    windowStart = 1;
    windowEnd = totalAvailable;
  } else {
    // Ensure window doesn't exceed max available level
    windowEnd = Math.min(windowEnd, maxLevelInDesigner);
    // If adjusted end is less than 5 levels, shift window back to ensure 5 levels
    if (windowEnd - windowStart + 1 < 5) {
      windowStart = Math.max(1, windowEnd - 4);
    }
  }

  console.log('[window] unlockedLevel:', unlockedLevel, 'nextLevelToAssign:', nextLevelToAssign, 'maxLevelInDesigner:', maxLevelInDesigner, 'windowStart:', windowStart, 'windowEnd:', windowEnd);

  const levels: number[] = [];
  for (let i = windowStart; i <= windowEnd; i++) {
    levels.push(i);
  }
  return levels;
}

export function useSkillTree() {
  const context = useContext(SkillTreeContext);
  if (!context) throw new Error("useSkillTree must be used within SkillTreeProvider");
  return context;
}

export { iconMap };
