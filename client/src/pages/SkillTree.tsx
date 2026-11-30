import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { isHabitScheduledOn } from "@shared/habitSchedule";
import { createPortal } from "react-dom";
import { SkillTreeProvider, useSkillTree, isUnnamedNode, sortByTreeOrder, findAvailableNode, type Skill, type GlobalSkill, type Area, type Project } from "@/lib/skill-context";
import { MenuProvider, useMenu } from "@/lib/menu-context";
import { XP_PER_LEVEL } from "@/lib/skill-xp";
import { AreaMenu, extendedIconMap } from "@/components/AreaMenu";
import { SkillNode } from "@/components/SkillNode";
import { getErrorBarBlocks } from "@/components/ErrorProgressPopup";
import { SkillConnection } from "@/components/SkillConnection";
import { SkillDesigner } from "@/components/SkillDesigner";
import { QuestCompletedCelebration } from "@/components/QuestCompletedCelebration";
import { QuestUpdatedCelebration } from "@/components/QuestUpdatedCelebration";
import { QuestUpdatedPopup } from "@/components/QuestUpdatedPopup";
import { HabitStreakModal } from "@/components/HabitStreakModal";
import { useHabits } from "@/lib/useHabits";
import { useManualTasks } from "@/lib/useManualTasks";
import { useTodayTaskSlots, getCurrentTimeSlotKey } from "@/lib/useTodayTaskSlots";
import { FolderKanban, Flag } from "lucide-react";
import { SpaceRepetitionModal, calculateStatus, calculateStatusL2, type SpaceRepetitionPractice } from "@/components/SpaceRepetitionModal";
import { MealTrackerModal } from "@/components/MealTrackerModal";
import { ProgressModal } from "@/components/ProgressModal";
import { TodayProgressModal } from "@/components/TodayProgressModal";
import { ProgressBar } from "@/components/ProgressBar";
import { BookTracker } from "@/components/BookTracker";
import { QuestionsTracker } from "@/components/QuestionsTracker";
import FinancialGoals from "@/components/FinancialGoals";
import NecesidadesCasa from "../components/NecesidadesCasa";
import ClothingInventory, { useClothingInventoryItems } from "../components/ClothingInventory";
import ClothingPriorityList from "../components/ClothingPriorityList";
import HouseInventory, { useHouseInventoryItems } from "../components/HouseInventory";
import HousePriorityList from "../components/HousePriorityList";
import HouseRepairsList from "../components/HouseRepairsList";
import { EvidenceBoardModalWrapper } from "@/components/EvidenceBoardModal";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Sun, Moon, BookOpen, Trash2, Plus, Users, Map as MapIcon, Skull, Scroll, Pencil, User, Menu, ChevronLeft, ChevronRight, Lightbulb, Telescope, Wrench, Globe, ChevronDown, Target, FolderOpen, Image, Grid, Flame, Dumbbell, Star, Bookmark, Circle, House, BicepsFlexed, CalendarCheck, Utensils, Shield, Sparkles, Award, Gem, Crosshair, Feather, Rocket, Anchor, Lock, Shirt, OctagonAlert, TriangleAlert, ShieldAlert, Bomb, Biohazard, CircleAlert, Radiation, Check, HelpCircle, PiggyBank, Search, X, Pentagon, Trophy, Split, NotebookPen, CircleCheck, Mountain } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import { DiaryProvider, useDiary } from "@/lib/diary-context";
import { XpPopupProvider, useXpPopup } from "@/lib/xp-popup-context";
import { AreaXpPopupProvider } from "@/lib/area-xp-popup-context";
import { InsightsCounterPopupProvider } from "@/lib/insights-counter-popup-context";
import { BodyProgressProvider, useBodyProgress } from "@/lib/body-progress-context";
import { BodyGainPopupProvider, useBodyGainPopup } from "@/lib/body-gain-popup-context";
import { BugProgressPopupProvider, useBugProgressPopup } from "@/lib/bug-progress-popup-context";
import { ErrorProgressPopupProvider } from "@/lib/error-progress-popup-context";
import { ErrorCelebrationProvider, useErrorCelebration } from "@/lib/error-celebration-context";
import { BUG_POPUP_VISIBLE_MS, type BugProgressSnapshot } from "@/components/BugProgressPopup";
import { BUG_CATEGORIES, BUG_BAR_MODES, BugNombreAccionInputs, BugCategoriaPicker, BugBarModePicker, newReflexion, type BugCategoria, type BugBarMode } from "@/components/bug-wizard-fields";
import { getPopupBusyDelay, POPUP_VISIBLE_MS, runPopupQueue } from "@/lib/popup-coordinator";
import { LevelUpCelebrationProvider } from "@/lib/level-up-celebration-context";
import { PowerCelebrationProvider } from "@/lib/power-celebration-context";
import { TodayProgressPopupProvider } from "@/lib/today-progress-popup-context";
import { PendingRewardsProvider } from "@/lib/pending-rewards-context";
import { type BodyLink } from "@/components/BodyLinkPicker";
import { SkillLinkPicker } from "@/components/SkillLinkPicker";
import { EntryLinkPicker } from "@/components/EntryLinkPicker";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useQuery, useMutation, useQueryClient, useQueries } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { JournalCharacter, JournalPlace, JournalShadow, JournalShadowPage, JournalLearning, JournalDiscovery, JournalStrategy, JournalQuestion, JournalTool, JournalThought, HabitRecord, StrategyLabel } from "@shared/schema";
import { StrategyLabelPicker, StrategyCountBadge, StrategyLabelTag } from "@/components/strategy-label";
import { OnboardingGuide, HelpButton, useOnboarding } from "@/components/OnboardingGuide";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { SkillsGridJournal } from "@/components/SkillsGridJournal";
import { JournalStrugglesSection } from "@/components/JournalStrugglesSection";
import { AchievementsHall } from "@/components/AchievementsHall";
import { BodyStrengthPanel } from "@/components/BodyStrengthPanel";
import { LevelNavigationPanel, type LevelNavItem } from "@/components/LevelNavigationPanel";
import { GoalsButton, CompletedGoalsJournal } from "@/components/GoalsPanel";
import { RadarSkillMapModal } from "@/components/RadarSkillMapModal";
import { CumbreCard, cumbreTitleOf, isCumbreReached } from "@/components/CumbreCard";
import { SkillsSparkIcon } from "@/components/SkillsSparkIcon";
import { QuestFilterTabs, type QuestTabGroup } from "@/components/QuestFilterTabs";
import { NodeConfirmFeedbackProvider, useNodeConfirmFeedback } from "@/lib/node-confirm-feedback-context";
import { JournalQuickAddDialog, type JournalQuickAddKind } from "@/components/JournalQuickAddDialog";
import { clampToWordLimit, getNodeTitleWordLimit } from "@/lib/node-title-settings";
import { useLongPress } from "@/lib/use-long-press";

function calculateVisibleLevels(skills: Skill[], endOfAreaLevel?: number): Set<number> {
  const visibleLevels = new Set<number>();
  
  const levelMap = new Map<number, Skill[]>();
  skills.forEach(skill => {
    if (!levelMap.has(skill.level)) {
      levelMap.set(skill.level, []);
    }
    levelMap.get(skill.level)!.push(skill);
  });
  
  const sortedLevels = Array.from(levelMap.keys())
    .sort((a, b) => a - b)
    // Filter out staged levels (those > endOfAreaLevel when endOfAreaLevel is active)
    .filter(level => !endOfAreaLevel || level <= endOfAreaLevel);
  
  if (sortedLevels.length === 0) return visibleLevels;
  
  const firstLevel = sortedLevels[0];
  visibleLevels.add(firstLevel);
  
  for (let i = 1; i < sortedLevels.length; i++) {
    const currentLevel = sortedLevels[i];
    const previousLevel = sortedLevels[i - 1];
    
    const previousLevelSkills = levelMap.get(previousLevel);
    if (previousLevelSkills && previousLevelSkills.length > 0) {
      // Gating node must be the current last node by levelPosition, not the stored
      // isFinalNode flag: that flag only gets reassigned by the add/move/delete code
      // paths, so it goes stale when a node is added below the old final node (it keeps
      // isFinalNode=1 while no longer being last) -- confirming that stale node would
      // wrongly open the next level while the real new final node sits unconfirmed.
      const maxLevelPosition = Math.max(...previousLevelSkills.map(s => s.levelPosition ?? 0));
      const gatingNode = previousLevelSkills.find(s => s.levelPosition === maxLevelPosition) || previousLevelSkills.reduce(
        (max, s) => s.y > max.y ? s : max,
        previousLevelSkills[0]
      );
      
      if (gatingNode.status === "mastered") {
        visibleLevels.add(currentLevel);
        // Stop only if we've reached the end of the area marker
        if (endOfAreaLevel && currentLevel === endOfAreaLevel) {
          break;
        }
      } else {
        break;
      }
    }
  }
  
  return visibleLevels;
}

function TopRightControls({ onOpenDesigner, onOpenHabits, onOpenStrength, onOpenMealTracker, onOpenQuestions, onOpenEvidenceBoard, onOpenFinancialGoals, onOpenBookTracker, onOpenAllAreaBugs, onOpenHomeNeeds, onOpenClothingInventory, onOpenTodayProgress, onOpenRadarMap }: { onOpenDesigner: () => void; onOpenHabits: () => void; onOpenStrength: () => void; onOpenMealTracker: () => void; onOpenQuestions: () => void; onOpenEvidenceBoard: () => void; onOpenFinancialGoals: () => void; onOpenBookTracker: () => void; onOpenAllAreaBugs: () => void; onOpenHomeNeeds: () => void; onOpenClothingInventory: () => void; onOpenTodayProgress: () => void; onOpenRadarMap: () => void }) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const currentTheme = resolvedTheme || theme;
  const { openDiary } = useDiary();
  const [isOpen, setIsOpen] = useState(false);
  const { data: habitsData } = useHabits();

  const handleAction = (action: () => void) => {
    action();
    setIsOpen(false);
  };

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const habitsScheduledToday = (habitsData || []).filter((h) => {
    if (h.endDate && h.endDate < todayStr) return false;
    return isHabitScheduledOn(h, now);
  });

  const todayRecordQueries = useQueries({
    queries: habitsScheduledToday.map((h) => ({
      queryKey: ["habit-records", h.id, todayStr, todayStr],
      queryFn: async () => {
        const res = await fetch(`/api/habit-records/${h.id}?startDate=${todayStr}&endDate=${todayStr}`);
        if (!res.ok) throw new Error("Failed to fetch habit records");
        return res.json() as Promise<HabitRecord[]>;
      },
    })),
  });

  const { data: spaceRepPractices = [] } = useQuery({
    queryKey: ["space-repetition"],
    queryFn: async () => {
      const res = await fetch("/api/space-repetition");
      if (!res.ok) throw new Error("Failed to fetch space repetition practices");
      return res.json() as Promise<SpaceRepetitionPractice[]>;
    },
  });

  const pendingSpaceRepCount = spaceRepPractices.filter((p) => {
    const status = p.level === 2 ? calculateStatusL2(p) : calculateStatus(p);
    return status === "expires_soon" || status === "loss" || status === "frozen";
  }).length;

  // El badge de "Progreso de hoy" cuenta las tareas pendientes (hábito, nodo, práctica o
  // manual) de la franja horaria actual (mañana/mediodía/tarde/noche) — igual criterio que
  // usa el acordeón del modal para agrupar. Una tarea sin ninguna franja asignada (ni a mano
  // ni por defecto) NO cuenta acá: cae en "Sin asignar" en el modal, que no es una franja
  // horaria puntual, así que no debe inflar el conteo de "ahora" con tareas de todo el día.
  const { areas: todayAreas, projects: todayProjects } = useSkillTree();
  const currentSlotKey = getCurrentTimeSlotKey();
  const { data: todaySlotsData } = useTodayTaskSlots(todayStr, true);
  const slotByTaskKey = new Map<string, string>();
  (todaySlotsData || []).forEach((s) => slotByTaskKey.set(`${s.taskType}:${s.taskId}`, s.slot));
  const habitDefaultSlotsById = new Map<string, string[]>();
  (habitsData || []).forEach((h) => {
    const raw = Array.isArray(h.defaultTimeSlots) ? h.defaultTimeSlots : [];
    if (raw.length > 0) habitDefaultSlotsById.set(h.id, raw);
  });
  const isInCurrentSegment = (key: string, habitId?: string) => {
    const manual = slotByTaskKey.get(key);
    if (manual !== undefined) return manual === currentSlotKey;
    if (habitId) return (habitDefaultSlotsById.get(habitId) ?? []).includes(currentSlotKey);
    return false;
  };

  const pendingHabitsInSegment = habitsScheduledToday.filter((h, i) => {
    const done = (todayRecordQueries[i]?.data as HabitRecord[] | undefined)?.some(
      (r) => r.date === todayStr && r.completed === 1
    );
    return !done && isInCurrentSegment(`habit:${h.id}`, h.id);
  }).length;

  const countPendingNodesInSegment = (list: (Area | Project)[]) =>
    list.reduce(
      (sum, parent) =>
        sum +
        (parent.skills || []).filter(
          (s) => s.plannedDate === todayStr && s.status !== "mastered" && isInCurrentSegment(`node:${s.id}`)
        ).length,
      0
    );
  const pendingNodesInSegment =
    countPendingNodesInSegment(Array.isArray(todayAreas) ? todayAreas : []) +
    countPendingNodesInSegment(Array.isArray(todayProjects) ? todayProjects : []);


  const { data: todayManualTasks } = useManualTasks(todayStr, true);
  const pendingManualInSegment = (todayManualTasks || []).filter(
    (t) => t.done !== 1 && isInCurrentSegment(`manual:${t.id}`)
  ).length;

  const pendingNodesTodayCount =
    pendingHabitsInSegment + pendingNodesInSegment + pendingManualInSegment;
  // El badge no muestra cuántas son: 1 si queda al menos una en la franja actual, 0 si no.
  const hasPendingInSegment = pendingNodesTodayCount > 0;

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col items-end gap-2">
      <button
        className="h-7 w-7 rounded-full bg-transparent flex items-center justify-center"
        onClick={() => setIsOpen((prev) => !prev)}
        data-testid="button-controls-toggle"
        title="Abrir controles"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/70 transition-colors hover:bg-foreground" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="flex max-h-[calc(100dvh-4.5rem)] flex-col items-end gap-2 overflow-y-auto overscroll-contain scrollbar-hide [&>*]:shrink-0 rounded-2xl border border-border/40 bg-background/65 p-2 backdrop-blur-md"
          >
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(() => setTheme(currentTheme === "dark" ? "light" : "dark"))}
              data-testid="button-theme-toggle"
              title="Modo de luz"
            >
              {currentTheme === "dark" ? (
                <Sun className="h-4 w-4 mx-auto" />
              ) : (
                <Moon className="h-4 w-4 mx-auto" />
              )}
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(openDiary)}
              data-testid="button-diary-toggle"
              data-onboarding="diary-button"
              title="Quest Diary"
            >
              <BookOpen className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenDesigner)}
              title="Skill Designer"
            >
              <Scroll className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="relative h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenHabits)}
              title="Habit Streak"
            >
              <Flame className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="relative h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenTodayProgress)}
              title="Progreso de hoy"
            >
              <CalendarCheck className="h-4 w-4 mx-auto" />
              <span
                className={cn(
                  "absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-background px-1 text-[10px] leading-none",
                  hasPendingInSegment
                    ? "bg-black font-bold text-white dark:bg-white dark:text-black"
                    : "bg-muted-foreground/60 font-semibold text-background"
                )}
              >
                {hasPendingInSegment ? 1 : 0}
              </span>
            </button>
            <button
              className="relative h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenStrength)}
              title="Space Repetition"
            >
              <Dumbbell className="h-4 w-4 mx-auto" />
              {pendingSpaceRepCount > 0 && (
                // Más chico y más tenue que el badge de "Progreso de hoy": la notificación de
                // repetición espaciada queda deliberadamente menos visible que la de hoy.
                <span className="absolute -top-0.5 -right-0.5 flex h-3 min-w-3 items-center justify-center rounded-full border border-background bg-muted-foreground/60 px-0.5 text-[8px] font-semibold leading-none text-background">
                  {pendingSpaceRepCount > 99 ? "99+" : pendingSpaceRepCount}
                </span>
              )}
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenRadarMap)}
              title="Mapa de habilidades"
            >
              <Pentagon className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenAllAreaBugs)}
              title="Errores"
            >
              <Circle className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenMealTracker)}
              title="Comida"
            >
              <Utensils className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenQuestions)}
              title="Preguntas"
            >
              <HelpCircle className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenEvidenceBoard)}
              title="Diario de pistas"
              data-testid="button-evidence-board"
            >
              <Search className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenFinancialGoals)}
              title="Metas financieras"
            >
              <PiggyBank className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenBookTracker)}
              title="Book Tracker"
            >
              <Bookmark className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenHomeNeeds)}
              title="Necesidades de tu casa"
            >
              <House className="h-4 w-4 mx-auto" />
            </button>
            <button
              className="h-8 w-8 rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
              onClick={() => handleAction(onOpenClothingInventory)}
              title="Inventario de Ropa"
            >
              <Shirt className="h-4 w-4 mx-auto" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface SourceBugRecord {
  id: string;
  bugId: string;
  skillId?: string | null;
  skillIds?: string[];
  skillName?: string | null;
  skillNames?: string[];
  bodyLinks?: BodyLink[];
  fecha: string;
  situacion: string;
  disparador: string;
  estrategia: string;
  resultado: "victoria" | "empate" | "derrota";
  reflexion?: string;
  aprendizaje?: string;
}

interface LinkedGlobalSkill {
  id: string;
  name: string;
  areaId?: string | null;
  currentXp: number;
  goalXp?: number | null;
  level?: number;
}

interface BugRecordXpAward {
  xpAmount: number;
  skillId: string;
  skillName: string;
  areaId?: string | null;
  xpBefore: number;
  xpAfter: number;
  xpMax?: number | null;
  level?: number;
}

interface BugRecordCreateResponse extends SourceBugRecord {
  // Estrategia que esta victoria sumó a las "Estrategias" del Journal (null si ya estaba).
  newStrategy?: string | null;
  xpAward?: BugRecordXpAward;
  xpAwards?: BugRecordXpAward[];
  bugProgress?: {
    bugName: string;
    victoryCountBefore: number;
    victoryCountAfter: number;
    statusBefore: "identificado" | "debugueando" | "debugueado";
    statusAfter: "identificado" | "debugueando" | "debugueado";
  };
}

interface SourceBug {
  id: string;
  nombre: string;
  status: "identificado" | "debugueando" | "debugueado";
  victoryCount: number;
  desc: string;
  aparece: string[];
  disparadores: string[];
  estrategias: string[];
  accion?: string;
  categoria?: BugCategoria;
  barMode?: BugBarMode;
  manualDebugueado?: 0 | 1;
  reflexiones?: Array<{ id: string; texto: string; fecha: string }>;
  registros: SourceBugRecord[];
}


type JournalEntry = JournalCharacter | JournalPlace | JournalShadow;

function JournalSection({ 
  type, 
  entries,
  isLoading,
  onAdd,
  onEdit,
  onDelete 
}: { 
  type: "characters" | "places";
  entries: JournalEntry[];
  isLoading: boolean;
  onAdd: (entry: { name: string; action: string; description: string }) => void;
  onEdit: (id: string, entry: { name: string; action: string; description: string }) => void;
  onDelete: (id: string) => void;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [extraInfo, setExtraInfo] = useState("");
  const [selectedEntry, setSelectedEntry] = useState<JournalEntry | null>(null);
  const [viewingEntry, setViewingEntry] = useState<JournalEntry | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const longPressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleAddNew = () => {
    if (!name.trim()) return;
    onAdd({ name: name.trim().toUpperCase(), action: "", description: description.trim() });
    setIsAdding(false);
    setName("");
    setDescription("");
  };

  const handleAddExtraInfo = () => {
    if (!extraInfo.trim() || !selectedEntry) return;
    const newDescription = selectedEntry.description 
      ? `${selectedEntry.description}\n${extraInfo.trim()}` 
      : extraInfo.trim();
    onEdit(selectedEntry.id, { 
      name: selectedEntry.name, 
      action: "", 
      description: newDescription 
    });
    setSelectedEntry(null);
    setExtraInfo("");
  };

  const handleSaveEdit = () => {
    if (!name.trim() || !selectedEntry) return;
    onEdit(selectedEntry.id, { 
      name: name.trim().toUpperCase(), 
      action: "", 
      description: description.trim() 
    });
    setSelectedEntry(null);
    setIsEditMode(false);
    setName("");
    setDescription("");
  };

  const handleDelete = () => {
    if (selectedEntry) {
      onDelete(selectedEntry.id);
      setSelectedEntry(null);
      setIsEditMode(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleCloseDialog = () => {
    setSelectedEntry(null);
    setIsEditMode(false);
    setExtraInfo("");
    setShowDeleteConfirm(false);
  };

  const emptyMessage = type === "characters" ? "No characters" : type === "places" ? "No places" : "No shadows";
  const countLabel = type === "characters" ? "characters" : type === "places" ? "places" : "shadows";
  const Icon = type === "characters" ? Users : type === "places" ? MapIcon : Skull;

  if (isLoading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">Loading...</div>;
  }

  const handleLeftLongPressStart = () => {
    longPressTimer.current = setTimeout(() => {
      setIsAdding(true);
      setName("");
      setDescription("");
    }, 500);
  };

  const handleLeftLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleRightLongPressStart = () => {
    if (!viewingEntry) return;
    longPressTimer.current = setTimeout(() => {
      setSelectedEntry(viewingEntry);
      setName(viewingEntry.name);
      setDescription(viewingEntry.description || "");
      setExtraInfo("");
      setIsEditMode(false);
    }, 500);
  };

  const handleRightLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div className="flex-shrink-0 mb-3 pb-2 border-b border-zinc-700/50">
        <span className="text-xs text-zinc-500 uppercase tracking-wider">
          {entries.length} {countLabel}
        </span>
        <div className="h-px w-8 bg-gradient-to-r from-zinc-600 to-transparent mt-1" />
      </div>

      <div className="flex-1 min-h-0 flex flex-col">

      <Dialog open={isAdding} onOpenChange={(open) => !open && setIsAdding(false)}>
        <DialogContent className="sm:max-w-md bg-zinc-900 border border-zinc-700">
          <VisuallyHidden>
            <DialogTitle>Add {type === "characters" ? "Character" : type === "places" ? "Place" : "Shadow"}</DialogTitle>
          </VisuallyHidden>
          
          <div className="space-y-4">
            <div className="border-b border-zinc-700/50 pb-2">
              <h3 className="font-medium text-zinc-100">
                Add {type === "characters" ? "Character" : type === "places" ? "Place" : "Shadow"}
              </h3>
              <div className="h-px w-8 bg-gradient-to-r from-zinc-500 to-transparent mt-1" />
            </div>
            <Input
              placeholder="NAME"
              value={name}
              onChange={(e) => setName(e.target.value.toUpperCase())}
              className="uppercase bg-zinc-800 border-zinc-700 text-zinc-200 placeholder:text-zinc-500"
              data-testid={`input-${type}-name`}
            />
            <Textarea
              placeholder="Description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="bg-zinc-800 border-zinc-700 text-zinc-200 placeholder:text-zinc-500 resize-none"
              data-testid={`input-${type}-description`}
            />
            <div className="flex gap-2 pt-2">
              <Button size="sm" onClick={handleAddNew} className="bg-zinc-700 hover:bg-zinc-600 text-zinc-200" data-testid={`button-save-${type}`}>
                Add
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setIsAdding(false)} className="text-zinc-400 hover:text-zinc-300">
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedEntry} onOpenChange={(open) => !open && handleCloseDialog()}>
        <DialogContent className="sm:max-w-md bg-zinc-900 border border-zinc-700">
          <VisuallyHidden>
            <DialogTitle>{selectedEntry?.name}</DialogTitle>
          </VisuallyHidden>
          
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-700/50 pb-2">
              <div>
                <h3 className="font-medium text-zinc-100 uppercase">{selectedEntry?.name}</h3>
                <div className="h-px w-8 bg-gradient-to-r from-zinc-500 to-transparent mt-1" />
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsEditMode(!isEditMode)}
                  className="h-8 w-8 p-0 text-zinc-400 hover:text-zinc-200"
                  data-testid={`button-edit-mode-${type}`}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="h-8 w-8 p-0 text-zinc-400 hover:text-zinc-200"
                  data-testid={`button-delete-${type}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {selectedEntry?.description && !isEditMode && (
              <p className="text-sm text-zinc-400 whitespace-pre-line leading-relaxed">{selectedEntry.description}</p>
            )}

            {!isEditMode ? (
              <div className="flex gap-2">
                <Input
                  placeholder="Add more info..."
                  value={extraInfo}
                  onChange={(e) => setExtraInfo(e.target.value)}
                  className="flex-1 bg-zinc-800 border-zinc-700 text-zinc-200 placeholder:text-zinc-500"
                  data-testid={`input-${type}-extra`}
                />
                <Button 
                  size="sm" 
                  variant="ghost" 
                  onClick={handleAddExtraInfo} 
                  disabled={!extraInfo.trim()}
                  className="text-zinc-400 hover:text-zinc-200"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <Input
                  placeholder="NAME"
                  value={name}
                  onChange={(e) => setName(e.target.value.toUpperCase())}
                  className="uppercase bg-zinc-800 border-zinc-700 text-zinc-200 placeholder:text-zinc-500"
                  data-testid={`input-edit-${type}-name`}
                />
                <Textarea
                  placeholder="Description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="bg-zinc-800 border-zinc-700 text-zinc-200 placeholder:text-zinc-500 resize-none"
                  data-testid={`input-edit-${type}-description`}
                />
                <div className="flex gap-2">
                  <Button 
                    size="sm" 
                    onClick={handleSaveEdit}
                    className="bg-zinc-700 hover:bg-zinc-600 text-zinc-200"
                  >
                    Save
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    onClick={() => setIsEditMode(false)}
                    className="text-zinc-400 hover:text-zinc-300"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>

          {showDeleteConfirm && (
            <div className="pt-4 border-t border-zinc-700 mt-4">
              <p className="text-sm text-zinc-400 mb-3">Delete this entry?</p>
              <div className="flex gap-2">
                <Button 
                  size="sm" 
                  onClick={handleDelete}
                  className="bg-red-900/50 hover:bg-red-900 text-red-200"
                >
                  Delete
                </Button>
                <Button 
                  size="sm" 
                  variant="ghost" 
                  onClick={() => setShowDeleteConfirm(false)}
                  className="text-zinc-400 hover:text-zinc-300"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex flex-1 min-h-0 flex-col sm:flex-row gap-5 sm:gap-4">
          <div 
            className="w-full sm:w-1/2 flex flex-col bg-zinc-800/30 rounded border border-zinc-700/50 p-3 cursor-pointer min-h-0"
            onTouchStart={handleLeftLongPressStart}
            onTouchEnd={handleLeftLongPressEnd}
            onTouchCancel={handleLeftLongPressEnd}
            onMouseDown={handleLeftLongPressStart}
            onMouseUp={handleLeftLongPressEnd}
            onMouseLeave={handleLeftLongPressEnd}
          >
            <div className="flex-1 min-h-0 w-full overflow-y-auto pr-2 minimal-scrollbar">
            {entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Icon className="h-8 w-8 text-zinc-600 mb-3" />
                <p className="text-zinc-500 text-sm">{emptyMessage}</p>
                <p className="text-zinc-600 text-xs mt-2">Mantené presionado para agregar</p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {entries.map((entry, index) => (
                  <div key={entry.id}>
                    <button
                      onClick={(e) => { e.stopPropagation(); setViewingEntry(entry); }}
                      className={`w-full text-left px-3 py-2 rounded text-sm uppercase transition-all cursor-pointer select-none ${
                        viewingEntry?.id === entry.id 
                          ? "bg-zinc-700 text-zinc-100 shadow-sm" 
                          : "text-zinc-400 hover:bg-zinc-700/50 hover:text-zinc-200"
                      }`}
                      data-testid={`card-${type}-${entry.id}`}
                    >
                      {entry.name}
                    </button>
                    {index < entries.length - 1 && (
                      <div className="h-px bg-zinc-700/30 mx-2" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        
        <div 
          className="w-full sm:w-1/2 flex flex-col bg-zinc-800/20 rounded border border-zinc-700/50 p-4 cursor-pointer min-h-0"
          onTouchStart={handleRightLongPressStart}
          onTouchEnd={handleRightLongPressEnd}
          onTouchCancel={handleRightLongPressEnd}
          onMouseDown={handleRightLongPressStart}
          onMouseUp={handleRightLongPressEnd}
          onMouseLeave={handleRightLongPressEnd}
        >
          {viewingEntry ? (
            <>
              <div className="border-b border-zinc-700/50 pb-2 mb-4 flex-shrink-0">
                <h3 className="font-medium text-zinc-100 uppercase tracking-wide">{viewingEntry.name}</h3>
                <div className="h-px w-12 bg-gradient-to-r from-zinc-500 to-transparent mt-2" />
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar">
                {viewingEntry.description && (
                  <p className="text-sm text-zinc-400 whitespace-pre-line leading-relaxed">{viewingEntry.description}</p>
                )}
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-zinc-600 text-sm">
              Seleccioná una entrada
            </div>
          )}
        </div>
      </div>
      </div>
      </div>
    </div>
  );
}

// Professional FlipBook Bestiary Component
// Spread-based pagination (2 entries per spread), toolbar, thumbnails, progress bar

function BestiarySection({
  entries,
  isLoading,
  onAdd,
  onEdit,
  onDelete,
  onMarkDefeated,
}: {
  entries: JournalShadow[];
  isLoading: boolean;
  onAdd: (entry: { name: string; action: string; description: string }) => void;
  onEdit: (id: string, entry: { name: string; action: string; description: string; imageUrl?: string }) => void;
  onDelete: (id: string) => void;
  onMarkDefeated: (id: string, defeated: 0 | 1) => void;
}) {
  const isMobile = useIsMobile();
  
  const [spread, setSpread] = useState(0);
  const [flipping, setFlipping] = useState(false);
  const [flipDir, setFlipDir] = useState<"next" | "prev" | null>(null);
  const [showThumbs, setShowThumbs] = useState(!isMobile);
  const [selectedEntryIdx, setSelectedEntryIdx] = useState(0);
  const [isAdding, setIsAdding] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newImageUrl, setNewImageUrl] = useState("");
  const [editedName, setEditedName] = useState("");
  const [editedDescription, setEditedDescription] = useState("");
  const [editedImageUrl, setEditedImageUrl] = useState("");
  const [newImagePreview, setNewImagePreview] = useState<string | null>(null);
  const [editedImagePreview, setEditedImagePreview] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const currentSpread = selectedEntryIdx;
  const leftEntry = entries[currentSpread] || null;
  const rightEntry = entries[currentSpread] || null;

  // Extra pages for the currently viewed beast (page 0 = the beast's own base
  // name/description/image; pages 1+ come from the journal_shadow_pages table and
  // share the beast's name but have their own description + image).
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [isEditingPage, setIsEditingPage] = useState(false);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editedPageDescription, setEditedPageDescription] = useState("");
  const [editedPageImageUrl, setEditedPageImageUrl] = useState("");
  const [editedPageImagePreview, setEditedPageImagePreview] = useState<string | null>(null);

  // Quick-add affordances: a hover-only photo icon over an empty image area, and a
  // hover-only "+" icon over an empty description area, so filling in a blank page
  // doesn't require opening the full edit dialog.
  const [isAddingDescription, setIsAddingDescription] = useState(false);
  const [quickDescription, setQuickDescription] = useState("");
  const quickPhotoInputRef = useRef<HTMLInputElement>(null);

  const queryClient = useQueryClient();
  const beastId = leftEntry?.id;

  const { data: shadowPages = [] } = useQuery<JournalShadowPage[]>({
    queryKey: ["/api/journal/shadows", beastId, "pages"],
    queryFn: async () => {
      if (!beastId) return [];
      const res = await fetch(`/api/journal/shadows/${beastId}/pages`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!beastId,
  });

  const totalPages = 1 + shadowPages.length;
  const activePage = currentPageIdx === 0
    ? { description: leftEntry?.description ?? "", imageUrl: leftEntry?.imageUrl ?? null, isBase: true as const, pageId: null as string | null }
    : {
        description: shadowPages[currentPageIdx - 1]?.description ?? "",
        imageUrl: shadowPages[currentPageIdx - 1]?.imageUrl ?? null,
        isBase: false as const,
        pageId: shadowPages[currentPageIdx - 1]?.id ?? null,
      };

  // Reset to the beast's first page whenever the selected beast changes
  useEffect(() => {
    setCurrentPageIdx(0);
  }, [selectedEntryIdx, beastId]);

  // Close the inline quick-add-description input whenever the viewed page changes
  useEffect(() => {
    setIsAddingDescription(false);
    setQuickDescription("");
  }, [selectedEntryIdx, currentPageIdx]);

  const goToPage = (idx: number) => {
    if (flipping) return;
    if (idx < 0) return;
    if (idx === currentPageIdx) return;

    if (idx >= totalPages) {
      void handleAddPage();
      return;
    }

    setFlipDir(idx > currentPageIdx ? "next" : "prev");
    setFlipping(true);
    setTimeout(() => {
      setCurrentPageIdx(idx);
      setFlipping(false);
      setFlipDir(null);
    }, 700);
  };

  const handleAddPage = async () => {
    if (!beastId || flipping) return;
    setFlipDir("next");
    setFlipping(true);
    try {
      const res = await fetch(`/api/journal/shadows/${beastId}/pages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "", imageUrl: null }),
      });
      if (res.ok) {
        await queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows", beastId, "pages"] });
      }
    } catch (error) {
      console.error("[Bestiary] Error adding page:", error);
    } finally {
      setTimeout(() => {
        setCurrentPageIdx((prev) => prev + 1);
        setFlipping(false);
        setFlipDir(null);
      }, 700);
    }
  };

  const goTo = (idx: number) => {
    // Guard checks
    if (flipping) return;
    if (idx < 0 || idx >= entries.length) return;
    if (idx === selectedEntryIdx) return;
    
    const dir = idx > selectedEntryIdx ? "next" : "prev";
    setFlipDir(dir);
    setFlipping(true);
    
    setTimeout(() => {
      setSelectedEntryIdx(idx);
      setFlipping(false);
      setFlipDir(null);
    }, 700);
  };

  // Update selectedEntryIdx when entries change
  useEffect(() => {
    if (entries.length === 0) {
      setSelectedEntryIdx(0);
    } else if (selectedEntryIdx >= entries.length) {
      // Clamp selectedEntryIdx to valid range
      const newIdx = entries.length - 1;
      setSelectedEntryIdx(newIdx);
    }
  }, [entries.length]);


  const handleAddBeast = () => {
    if (!newName.trim()) {
      alert("Por favor ingresa un nombre para la bestia");
      return;
    }
    if (!newDescription.trim()) {
      alert("Por favor ingresa una descripción");
      return;
    }
    console.log("[Bestiary] Adding beast:", { newName, newDescription, imageUrl: newImageUrl ? "present" : "none" });
    
    const addData: any = {
      name: newName.toUpperCase(),
      action: "",
      description: newDescription,
    };
    if (newImageUrl) {
      addData.imageUrl = newImageUrl;
    }
    
    onAdd(addData);
    
    // Clear form
    setNewName("");
    setNewDescription("");
    setNewImageUrl("");
    setNewImagePreview(null);
    setIsAdding(false);
  };

  const handleStartEdit = (entry: JournalShadow) => {
    setEditingId(entry.id);
    setEditedName(entry.name);
    setEditedDescription(entry.description);
    setEditedImageUrl(entry.imageUrl || "");
    setIsEditing(true);
  };

  const handleSaveEdit = () => {
    if (!editingId || !editedName.trim()) return;
    const updateData: any = {
      name: editedName.toUpperCase(),
      action: "",
      description: editedDescription,
    };
    if (editedImageUrl) {
      updateData.imageUrl = editedImageUrl;
    }
    onEdit(editingId, updateData);
    setIsEditing(false);
    setEditingId(null);
    setEditedName("");
    setEditedDescription("");
    setEditedImageUrl("");
    setEditedImagePreview(null);
  };

  const handleStartEditPage = (pageId: string, description: string, imageUrl: string | null) => {
    setEditingPageId(pageId);
    setEditedPageDescription(description);
    setEditedPageImageUrl(imageUrl || "");
    setIsEditingPage(true);
  };

  const handleSaveEditPage = async () => {
    if (!editingPageId) return;
    try {
      const res = await fetch(`/api/journal/shadow-pages/${editingPageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: editedPageDescription,
          imageUrl: editedPageImageUrl || null,
        }),
      });
      if (res.ok && beastId) {
        await queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows", beastId, "pages"] });
      }
    } catch (error) {
      console.error("[Bestiary] Error saving page:", error);
    }
    setIsEditingPage(false);
    setEditingPageId(null);
    setEditedPageDescription("");
    setEditedPageImageUrl("");
    setEditedPageImagePreview(null);
  };

  const handleDeleteCurrentPage = async () => {
    if (!editingPageId) return;
    if (!confirm("¿Eliminar esta página?")) return;
    try {
      const res = await fetch(`/api/journal/shadow-pages/${editingPageId}`, { method: "DELETE" });
      if (res.ok && beastId) {
        await queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows", beastId, "pages"] });
        setCurrentPageIdx((prev) => Math.max(0, prev - 1));
      }
    } catch (error) {
      console.error("[Bestiary] Error deleting page:", error);
    }
    setIsEditingPage(false);
    setEditingPageId(null);
    setEditedPageDescription("");
    setEditedPageImageUrl("");
    setEditedPageImagePreview(null);
  };

  // Quick-add a photo directly (no dialog): upload the file and save it straight to
  // whichever page is currently showing.
  const handleQuickPhotoSelected = async (file: File) => {
    if (!file || !file.type.startsWith("image/") || !leftEntry) return;
    try {
      const compressedFile = await compressImage(file);
      const formData = new FormData();
      formData.append("image", compressedFile);
      const response = await fetch("/api/journal/shadows/upload", {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message);
      }
      const { imageUrl } = await response.json();

      if (activePage.isBase) {
        onEdit(leftEntry.id, {
          name: leftEntry.name,
          action: "",
          description: leftEntry.description,
          imageUrl,
        });
      } else if (activePage.pageId) {
        const res = await fetch(`/api/journal/shadow-pages/${activePage.pageId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description: activePage.description, imageUrl }),
        });
        if (res.ok && beastId) {
          await queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows", beastId, "pages"] });
        }
      }
    } catch (error: any) {
      console.error("[Bestiary] Error quick-adding photo:", error);
      alert("Error al subir la imagen: " + error.message);
    }
  };

  // Quick-add a description directly (no dialog): save the inline textarea straight
  // to whichever page is currently showing.
  const handleQuickAddDescription = async () => {
    if (!leftEntry || !quickDescription.trim()) return;
    if (activePage.isBase) {
      onEdit(leftEntry.id, {
        name: leftEntry.name,
        action: "",
        description: quickDescription,
        imageUrl: leftEntry.imageUrl || undefined,
      });
    } else if (activePage.pageId) {
      try {
        const res = await fetch(`/api/journal/shadow-pages/${activePage.pageId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description: quickDescription, imageUrl: activePage.imageUrl }),
        });
        if (res.ok && beastId) {
          await queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows", beastId, "pages"] });
        }
      } catch (error) {
        console.error("[Bestiary] Error quick-adding description:", error);
      }
    }
    setIsAddingDescription(false);
    setQuickDescription("");
  };

  const compressImage = (file: File): Promise<File> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = document.createElement("img");
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(file);
            return;
          }

          // Max width/height: 600px (aggressive compression for DB)
          let width = img.width;
          let height = img.height;
          const maxSize = 600;

          if (width > height) {
            if (width > maxSize) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            }
          } else {
            if (height > maxSize) {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }

          canvas.width = width;
          canvas.height = height;
          ctx.drawImage(img, 0, 0, width, height);

          // Ultra-aggressive compression: 0.5 quality (~40-50KB max)
          canvas.toBlob(
            (blob) => {
              if (blob) {
                const compressedFile = new File([blob], file.name, {
                  type: "image/jpeg",
                  lastModified: Date.now(),
                });
                console.log(`[compress] Original: ${file.size}B, Compressed: ${blob.size}B`);
                resolve(compressedFile);
              } else {
                resolve(file);
              }
            },
            "image/jpeg",
            0.5
          );
        };
      };
    });
  };

  const handleImageUpload = async (file: File, mode: "new" | "edit" | "editPage") => {
    if (!file || !file.type.startsWith("image/")) {
      return;
    }

    // Show preview immediately
    const reader = new FileReader();
    reader.onload = (e) => {
      const preview = e.target?.result as string;
      if (mode === "edit") {
        setEditedImagePreview(preview);
      } else if (mode === "editPage") {
        setEditedPageImagePreview(preview);
      } else {
        setNewImagePreview(preview);
      }
    };
    reader.readAsDataURL(file);

    // Upload to server
    setIsUploadingImage(true);
    try {
      // Compress image before upload
      const compressedFile = await compressImage(file);

      const formData = new FormData();
      formData.append("image", compressedFile);

      const response = await fetch("/api/journal/shadows/upload", {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(30000), // 30 second timeout
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message);
      }

      const { imageUrl } = await response.json();
      if (mode === "edit") {
        setEditedImageUrl(imageUrl);
        setEditedImagePreview(imageUrl);
      } else if (mode === "editPage") {
        setEditedPageImageUrl(imageUrl);
        setEditedPageImagePreview(imageUrl);
      } else {
        setNewImageUrl(imageUrl);
        setNewImagePreview(imageUrl);
      }
    } catch (error: any) {
      console.error("Upload error:", error);
      alert("Error al subir la imagen: " + error.message);
      if (mode === "edit") {
        setEditedImagePreview(null);
        setEditedImageUrl("");
      } else if (mode === "editPage") {
        setEditedPageImagePreview(null);
        setEditedPageImageUrl("");
      } else {
        setNewImagePreview(null);
        setNewImageUrl("");
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  if (isLoading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">Loading...</div>;
  }

  if (entries.length === 0) {
    return (
      <div className="h-full flex flex-col bg-white dark:bg-zinc-900">
        <div className="flex items-center justify-between p-3 bg-zinc-100 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex-1" />
          <Button
            size="sm"
            onClick={() => setIsAdding(true)}
            className="bg-amber-700 hover:bg-amber-800 text-amber-50 text-xs"
          >
            + Agregar
          </Button>
        </div>
        <div className="flex-1 flex items-center justify-center text-center">
          <div>
            <BookOpen className="h-16 w-16 text-zinc-400 dark:text-zinc-600 mx-auto mb-4" />
            <p className="text-zinc-500 text-sm">No hay bestias registradas</p>
            <p className="text-zinc-400 dark:text-zinc-600 text-xs mt-2">Usa el botón "Agregar" para comenzar</p>
          </div>
        </div>
        <Dialog open={isAdding} onOpenChange={setIsAdding}>
          <DialogContent className="sm:max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
            <VisuallyHidden>
              <DialogTitle>Add Beast</DialogTitle>
            </VisuallyHidden>
            <div className="space-y-4">
              <div className="border-b border-zinc-200 dark:border-zinc-700/50 pb-2">
                <h3 className="font-medium text-zinc-900 dark:text-zinc-100">Agregar Bestia</h3>
              </div>
              <Input
                placeholder="NOMBRE"
                value={newName}
                onChange={(e) => setNewName(e.target.value.toUpperCase())}
                className="uppercase bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200"
              />
              <Textarea
                placeholder="Descripción"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                rows={4}
                className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 resize-none"
              />
              <div>
                <label className="text-xs text-zinc-500 dark:text-zinc-400 block mb-2">Imagen (opcional)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (file) handleImageUpload(file, "new");
                  }}
                  disabled={isUploadingImage}
                  className="w-full text-xs text-zinc-500 dark:text-zinc-400 file:bg-zinc-100 dark:file:bg-zinc-800 file:border file:border-zinc-300 dark:file:border-zinc-700 file:rounded file:px-2 file:py-1 file:text-xs file:text-zinc-500 dark:file:text-zinc-400 cursor-pointer"
                />
                {newImagePreview && (
                  <div className="mt-2 relative">
                    <img
                      src={newImagePreview}
                      alt="Preview"
                      className="w-full h-32 object-cover rounded bg-zinc-100 dark:bg-zinc-800"
                    />
                    <button
                      onClick={() => {
                        setNewImageUrl("");
                        setNewImagePreview(null);
                      }}
                      className="absolute top-1 right-1 bg-red-600 hover:bg-red-700 text-white text-xs px-2 py-1 rounded"
                    >
                      Remover
                    </button>
                  </div>
                )}
              </div>
              <Input
                type="text"
                placeholder="O pega una URL de imagen"
                value={newImageUrl}
                onChange={(e) => {
                  setNewImageUrl(e.target.value);
                  if (e.target.value && !newImagePreview) {
                    setNewImagePreview(e.target.value);
                  }
                }}
                disabled={isUploadingImage}
                className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-500 disabled:opacity-50"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={handleAddBeast}
                  disabled={isUploadingImage || !newName.trim()}
                  className="bg-amber-700 hover:bg-amber-800 text-amber-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isUploadingImage ? "Subiendo..." : "Agregar"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setIsAdding(false)} className="text-zinc-500 dark:text-zinc-400">
                  Cancelar
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-900">
      <style>{`
        @keyframes bestiaryFlipSheetNext {
          0% { transform: rotateY(0deg); box-shadow: 0 10px 30px rgba(0,0,0,0.3); }
          40% { transform: rotateY(-90deg); box-shadow: -30px 0 60px rgba(0,0,0,0.5); }
          100% { transform: rotateY(-180deg); box-shadow: 0 10px 30px rgba(0,0,0,0.3); }
        }
        @keyframes bestiaryFlipSheetPrev {
          0% { transform: rotateY(0deg); box-shadow: 0 10px 30px rgba(0,0,0,0.3); }
          40% { transform: rotateY(90deg); box-shadow: 30px 0 60px rgba(0,0,0,0.5); }
          100% { transform: rotateY(180deg); box-shadow: 0 10px 30px rgba(0,0,0,0.3); }
        }
        .bestiary-spread {
          perspective: 1800px;
          position: relative;
        }
        .bestiary-book {
          transform-style: preserve-3d;
          transition: none;
        }
        .bestiary-flip-sheet {
          position: absolute;
          top: 0;
          width: 50%;
          height: 100%;
          background-color: #000000;
          transform-style: preserve-3d;
          z-index: 10;
        }
        :root:not(.dark) .bestiary-flip-sheet {
          background-color: #ffffff;
        }
        .bestiary-flip-sheet.flipping-next {
          left: 50%;
          transform-origin: left center;
          animation: bestiaryFlipSheetNext 0.7s cubic-bezier(0.45, 0.05, 0.55, 0.95) forwards;
        }
        .bestiary-flip-sheet.flipping-prev {
          left: 4px;
          transform-origin: right center;
          animation: bestiaryFlipSheetPrev 0.7s cubic-bezier(0.45, 0.05, 0.55, 0.95) forwards;
        }
        /* Minimal scrollbar styling — matches the app-wide unified style */
        .bestiary-description::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        .bestiary-description::-webkit-scrollbar-track {
          background: transparent;
        }
        .bestiary-description::-webkit-scrollbar-thumb {
          background: rgba(113, 113, 122, 0.28);
          border-radius: 9999px;
        }
        .bestiary-description::-webkit-scrollbar-thumb:hover {
          background: rgba(113, 113, 122, 0.45);
        }
      `}</style>

      {/* Toolbar */}
      <div className="flex items-center gap-1 p-1.5 border-b border-zinc-200 dark:border-zinc-800">
        <Button
          size="icon"
          variant="outline"
          onClick={() => goTo(0)}
          disabled={flipping || isLoading || entries.length === 0 || selectedEntryIdx === 0}
          className="h-6 w-6 text-[10px] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
        >
          ⏮
        </Button>
        <Button
          size="icon"
          variant="outline"
          onClick={() => goTo(selectedEntryIdx - 1)}
          disabled={flipping || isLoading || entries.length === 0 || selectedEntryIdx === 0}
          className="h-6 w-6 text-[10px] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
        >
          ◀
        </Button>

        <Button
          size="icon"
          variant={showThumbs ? "default" : "outline"}
          onClick={() => setShowThumbs((prev) => !prev)}
          disabled={flipping || isLoading}
          className="h-6 w-6 shrink-0"
          title={showThumbs ? "Ocultar miniaturas" : "Mostrar miniaturas"}
        >
          <Grid className="h-3.5 w-3.5" />
        </Button>

        <div className="flex-1 h-0.5 bg-zinc-300 dark:bg-zinc-700 rounded-full overflow-hidden mx-0.5">
          <div
            className="h-full bg-amber-600 transition-all duration-300"
            style={{
              width: `${entries.length > 0 ? ((selectedEntryIdx + 1) / entries.length) * 100 : 0}%`,
            }}
          />
        </div>

        <Button
          size="icon"
          variant="outline"
          onClick={() => goTo(selectedEntryIdx + 1)}
          disabled={flipping || isLoading || entries.length === 0 || selectedEntryIdx === entries.length - 1}
          className="h-6 w-6 text-[10px] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
        >
          ▶
        </Button>
        <Button
          size="icon"
          variant="outline"
          onClick={() => goTo(entries.length - 1)}
          disabled={flipping || isLoading || entries.length === 0 || selectedEntryIdx === entries.length - 1}
          className="h-6 w-6 text-[10px] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
        >
          ⏭
        </Button>

        <Button
          size="icon"
          onClick={() => setIsAdding(true)}
          className="h-6 w-6 bg-amber-700 hover:bg-amber-800 text-amber-50 shrink-0"
          title="Agregar bestia"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col sm:flex-row gap-2 sm:gap-3 p-2 sm:p-3 overflow-y-auto sm:overflow-hidden bg-white dark:bg-zinc-900">
        {/* Thumbnail Panel */}
        {showThumbs && (
          <div
            className={
              isMobile
                ? "flex flex-row gap-1.5 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800 pb-2"
                : "w-16 flex flex-col gap-1.5 overflow-y-auto border-r border-zinc-200 dark:border-zinc-800 pr-2"
            }
          >
            {entries.map((entry, idx) => (
              <button
                key={entry.id}
                onClick={() => {
                  goTo(idx);
                }}
                className={`shrink-0 p-1.5 rounded text-[10px] text-center font-mono transition-colors ${
                  idx === selectedEntryIdx
                    ? "bg-amber-700 text-amber-50"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700"
                }`}
              >
                {entry.name.substring(0, 8).toUpperCase()}
              </button>
            ))}
          </div>
        )}

        {/* Book Spread */}
        <div className="flex-1 flex bestiary-spread w-full min-h-0">
          {/* Flip Sheet (flying page during animation) */}
          {flipping && (
            <div
              className={`bestiary-flip-sheet ${
                flipDir === "next" ? "flipping-next" : "flipping-prev"
              }`}
            />
          )}

          <div className="bestiary-book flex flex-col sm:flex-row gap-0 w-full h-auto sm:h-full min-h-0">
            {/* Left Page */}
            <div className="group flex-1 sm:flex-[1.25] min-h-[320px] sm:min-h-0 min-w-0 bg-white dark:bg-black shadow-2xl flex flex-col p-4 sm:p-6 lg:p-7 rounded-t sm:rounded-t-none sm:rounded-l">
              {leftEntry ? (
                <>
                  <div className="flex items-start justify-between gap-2 mb-2 pb-2 border-b-2 border-zinc-900/20 dark:border-white/20 flex-shrink-0">
                    <h2 className="font-serif text-base sm:text-sm font-bold text-zinc-900 dark:text-white uppercase">
                      {leftEntry.name}
                    </h2>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (activePage.isBase) {
                          handleStartEdit(leftEntry);
                        } else {
                          handleStartEditPage(activePage.pageId!, activePage.description, activePage.imageUrl);
                        }
                      }}
                      className="text-zinc-900 hover:bg-zinc-900/10 dark:text-white dark:hover:bg-white/20 flex-shrink-0 px-1"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex-1 min-h-0 font-serif text-lg sm:text-base lg:text-lg text-zinc-900 dark:text-white leading-relaxed overflow-y-auto pr-4 bestiary-description">
                    {activePage.description ? (
                      <p>{activePage.description}</p>
                    ) : isAddingDescription ? (
                      <div className="flex flex-col gap-2">
                        <Textarea
                          autoFocus
                          value={quickDescription}
                          onChange={(e) => setQuickDescription(e.target.value)}
                          placeholder="Descripción..."
                          rows={4}
                          className="bg-zinc-100 border-zinc-300 text-zinc-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 resize-none font-sans text-sm"
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={handleQuickAddDescription} className="bg-zinc-900/10 hover:bg-zinc-900/20 text-zinc-900 dark:bg-white/20 dark:hover:bg-white/30 dark:text-white text-xs h-7">
                            Guardar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setIsAddingDescription(false);
                              setQuickDescription("");
                            }}
                            className="text-zinc-500 dark:text-zinc-400 text-xs h-7"
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setIsAddingDescription(true)}
                        title="Agregar descripción"
                        className={`flex h-full w-full items-center justify-center transition-opacity ${
                          isMobile ? "opacity-70" : "opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        <Plus className="h-6 w-6 text-zinc-900/50 dark:text-white/50" />
                      </button>
                    )}
                  </div>
                  {totalPages > 1 && (
                    <div className="text-center text-xs text-zinc-900/40 dark:text-white/40 pt-2 flex-shrink-0">
                      Página {currentPageIdx + 1} / {totalPages}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center justify-center h-full text-zinc-900/50 dark:text-white/50 text-sm">
                  — blank page —
                </div>
              )}
            </div>

            {/* Spine */}
            <div className="w-full h-1 sm:h-full sm:w-1 bg-gradient-to-b from-gray-300 to-gray-400 dark:from-gray-800 dark:to-gray-900 shadow-lg" />

            {/* Right Page */}
            <div className="group relative flex-1 sm:flex-[0.9] min-h-[220px] sm:min-h-0 min-w-0 bg-white dark:bg-black shadow-2xl flex items-center justify-center p-4 sm:p-6 lg:p-8 rounded-b sm:rounded-b-none sm:rounded-r overflow-hidden">
              <div className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${flipping ? 'opacity-0' : 'opacity-100'}`}>
                {activePage.imageUrl ? (
                  <img src={activePage.imageUrl} alt={leftEntry?.name} className="max-h-full max-w-full object-contain" />
                ) : rightEntry ? (
                  <>
                    <input
                      ref={quickPhotoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        if (file) void handleQuickPhotoSelected(file);
                        e.currentTarget.value = "";
                      }}
                    />
                    <button
                      onClick={() => quickPhotoInputRef.current?.click()}
                      title="Agregar foto"
                      className={`flex flex-col items-center justify-center text-zinc-900/50 dark:text-white/50 transition-opacity ${
                        isMobile ? "opacity-70" : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      <Image className="h-8 w-8 mb-2" />
                      <p className="text-xs">Agregar foto</p>
                    </button>
                  </>
                ) : (
                  <div className="text-zinc-900/30 dark:text-white/30 text-xs">— blank page —</div>
                )}
              </div>

              {leftEntry && (
                <>
                  {currentPageIdx > 0 && (
                    <button
                      onClick={() => goToPage(currentPageIdx - 1)}
                      disabled={flipping}
                      title="Página anterior"
                      className="absolute bottom-3 left-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/70 dark:bg-black/60 border border-zinc-900/20 dark:border-white/20 text-zinc-900 dark:text-white hover:bg-white/90 dark:hover:bg-black/80 transition-colors disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    onClick={() => goToPage(currentPageIdx + 1)}
                    disabled={flipping}
                    title={currentPageIdx + 1 >= totalPages ? "Agregar página" : "Página siguiente"}
                    className={`absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/70 dark:bg-black/60 border border-zinc-900/20 dark:border-white/20 text-zinc-900 dark:text-white hover:bg-white/90 dark:hover:bg-black/80 transition-colors disabled:opacity-40 ${
                      currentPageIdx + 1 >= totalPages ? (isMobile ? "opacity-70" : "opacity-0 group-hover:opacity-100") : ""
                    }`}
                  >
                    {currentPageIdx + 1 >= totalPages ? <Plus className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Dialog */}
      <Dialog open={isAdding} onOpenChange={setIsAdding}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
          <VisuallyHidden>
            <DialogTitle>Add Beast</DialogTitle>
          </VisuallyHidden>
          <div className="space-y-4">
            <div className="border-b border-zinc-200 dark:border-zinc-700/50 pb-2">
              <h3 className="font-medium text-zinc-900 dark:text-zinc-100">Agregar Bestia</h3>
            </div>
            <Input
              placeholder="NOMBRE"
              value={newName}
              onChange={(e) => setNewName(e.target.value.toUpperCase())}
              className="uppercase bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200"
            />
            <Textarea
              placeholder="Descripción"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              rows={4}
              className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 resize-none"
            />
            <div>
              <label className="text-xs text-zinc-500 dark:text-zinc-400 block mb-2">Imagen (opcional)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file) handleImageUpload(file, "new");
                }}
                disabled={isUploadingImage}
                className="w-full text-xs text-zinc-500 dark:text-zinc-400 file:bg-zinc-100 dark:file:bg-zinc-800 file:border file:border-zinc-300 dark:file:border-zinc-700 file:rounded file:px-2 file:py-1 file:text-xs file:text-zinc-500 dark:file:text-zinc-400 cursor-pointer"
              />
              {newImagePreview && (
                <div className="mt-2 relative">
                  <img
                    src={newImagePreview}
                    alt="Preview"
                    className="w-full h-32 object-cover rounded bg-zinc-100 dark:bg-zinc-800"
                  />
                  <button
                    onClick={() => {
                      setNewImageUrl("");
                      setNewImagePreview(null);
                    }}
                    className="absolute top-1 right-1 bg-red-600 hover:bg-red-700 text-white text-xs px-2 py-1 rounded"
                  >
                    Remover
                  </button>
                </div>
              )}
            </div>
            <Input
              type="text"
              placeholder="O pega una URL de imagen"
              value={newImageUrl}
              onChange={(e) => {
                setNewImageUrl(e.target.value);
                if (e.target.value && !newImagePreview) {
                  setNewImagePreview(e.target.value);
                }
              }}
              disabled={isUploadingImage}
              className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-500 disabled:opacity-50"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleAddBeast} className="bg-amber-700 hover:bg-amber-800 text-amber-50">
                Agregar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setIsAdding(false)} className="text-zinc-500 dark:text-zinc-400">
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={isEditing} onOpenChange={setIsEditing}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
          <VisuallyHidden>
            <DialogTitle>Edit Beast</DialogTitle>
          </VisuallyHidden>
          <div className="space-y-4">
            <div className="border-b border-zinc-200 dark:border-zinc-700/50 pb-2">
              <h3 className="font-medium text-zinc-900 dark:text-zinc-100">Editar Bestia</h3>
            </div>
            <Input
              placeholder="NOMBRE"
              value={editedName}
              onChange={(e) => setEditedName(e.target.value.toUpperCase())}
              className="uppercase bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200"
            />
            <Textarea
              placeholder="Descripción"
              value={editedDescription}
              onChange={(e) => setEditedDescription(e.target.value)}
              rows={4}
              className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 resize-none"
            />
            <div>
              <label className="text-xs text-zinc-500 dark:text-zinc-400 block mb-2">Imagen (opcional)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file) handleImageUpload(file, "edit");
                }}
                disabled={isUploadingImage}
                className="w-full text-xs text-zinc-500 dark:text-zinc-400 file:bg-zinc-100 dark:file:bg-zinc-800 file:border file:border-zinc-300 dark:file:border-zinc-700 file:rounded file:px-2 file:py-1 file:text-xs file:text-zinc-500 dark:file:text-zinc-400 cursor-pointer"
              />
              {editedImagePreview && (
                <div className="mt-2 relative">
                  <img
                    src={editedImagePreview}
                    alt="Preview"
                    className="w-full h-32 object-cover rounded bg-zinc-100 dark:bg-zinc-800"
                  />
                  <button
                    onClick={() => {
                      setEditedImageUrl("");
                      setEditedImagePreview(null);
                    }}
                    className="absolute top-1 right-1 bg-red-600 hover:bg-red-700 text-white text-xs px-2 py-1 rounded"
                  >
                    Remover
                  </button>
                </div>
              )}
            </div>
            <Input
              type="text"
              placeholder="O pega una URL de imagen"
              value={editedImageUrl}
              onChange={(e) => {
                setEditedImageUrl(e.target.value);
                if (e.target.value && !editedImagePreview) {
                  setEditedImagePreview(e.target.value);
                }
              }}
              disabled={isUploadingImage}
              className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-500 disabled:opacity-50"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleSaveEdit} className="bg-zinc-900/10 hover:bg-zinc-900/20 text-zinc-900 dark:bg-white/20 dark:hover:bg-white/30 dark:text-white">
                Guardar
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  if (editingId) {
                    onDelete(editingId);
                    setIsEditing(false);
                  }
                }}
                className="bg-red-700 hover:bg-red-800 text-red-50"
              >
                <Trash2 className="h-3 w-3 mr-1" />
                Eliminar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setIsEditing(false)} className="text-zinc-500 dark:text-zinc-400">
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Page Dialog (extra beast pages: description + image only, name stays fixed) */}
      <Dialog open={isEditingPage} onOpenChange={setIsEditingPage}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
          <VisuallyHidden>
            <DialogTitle>Edit Page</DialogTitle>
          </VisuallyHidden>
          <div className="space-y-4">
            <div className="border-b border-zinc-200 dark:border-zinc-700/50 pb-2">
              <h3 className="font-medium text-zinc-900 dark:text-zinc-100">Editar página — {leftEntry?.name}</h3>
            </div>
            <Textarea
              placeholder="Descripción"
              value={editedPageDescription}
              onChange={(e) => setEditedPageDescription(e.target.value)}
              rows={4}
              className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 resize-none"
            />
            <div>
              <label className="text-xs text-zinc-500 dark:text-zinc-400 block mb-2">Imagen (opcional)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file) handleImageUpload(file, "editPage");
                }}
                disabled={isUploadingImage}
                className="w-full text-xs text-zinc-500 dark:text-zinc-400 file:bg-zinc-100 dark:file:bg-zinc-800 file:border file:border-zinc-300 dark:file:border-zinc-700 file:rounded file:px-2 file:py-1 file:text-xs file:text-zinc-500 dark:file:text-zinc-400 cursor-pointer"
              />
              {editedPageImagePreview && (
                <div className="mt-2 relative">
                  <img
                    src={editedPageImagePreview}
                    alt="Preview"
                    className="w-full h-32 object-cover rounded bg-zinc-100 dark:bg-zinc-800"
                  />
                  <button
                    onClick={() => {
                      setEditedPageImageUrl("");
                      setEditedPageImagePreview(null);
                    }}
                    className="absolute top-1 right-1 bg-red-600 hover:bg-red-700 text-white text-xs px-2 py-1 rounded"
                  >
                    Remover
                  </button>
                </div>
              )}
            </div>
            <Input
              type="text"
              placeholder="O pega una URL de imagen"
              value={editedPageImageUrl}
              onChange={(e) => {
                setEditedPageImageUrl(e.target.value);
                if (e.target.value && !editedPageImagePreview) {
                  setEditedPageImagePreview(e.target.value);
                }
              }}
              disabled={isUploadingImage}
              className="bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-500 disabled:opacity-50"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleSaveEditPage} className="bg-zinc-900/10 hover:bg-zinc-900/20 text-zinc-900 dark:bg-white/20 dark:hover:bg-white/30 dark:text-white">
                Guardar
              </Button>
              <Button
                size="sm"
                onClick={handleDeleteCurrentPage}
                className="bg-red-700 hover:bg-red-800 text-red-50"
              >
                <Trash2 className="h-3 w-3 mr-1" />
                Eliminar página
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setIsEditingPage(false)} className="text-zinc-500 dark:text-zinc-400">
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// A learning/tool entry is tagged with the skillId of the quest node it was created from.
// This maps that skillId to the area/project ("quest") it belongs to, so entries can be
// grouped into per-quest tabs inside the Journal's Discoveries/Tools sections.
interface SkillQuestInfo {
  key: string;
  name: string;
  color?: string;
}
type SkillQuestMap = Map<string, SkillQuestInfo>;


// Algunas entradas (Preguntas) vienen con el área/quest ya resuelta por el server, porque su
// nodo puede ser un sub-nodo que no está en questMap; questMap también tiene cada quest por su
// propia key ("area-<id>" / "project-<id>") para poder buscarla así.
type QuestTaggedEntry = { skillId?: string | null; areaId?: string | null; projectId?: string | null };

function entryQuestInfo(entry: QuestTaggedEntry, questMap: SkillQuestMap): SkillQuestInfo | undefined {
  if (entry.areaId) return questMap.get(`area-${entry.areaId}`);
  if (entry.projectId) return questMap.get(`project-${entry.projectId}`);
  return entry.skillId ? questMap.get(entry.skillId) : undefined;
}

function useQuestGroups<T extends QuestTaggedEntry>(entries: T[], questMap: SkillQuestMap): QuestTabGroup[] {
  return React.useMemo(() => {
    const groups = new Map<string, QuestTabGroup>();
    entries.forEach((entry) => {
      const info = entryQuestInfo(entry, questMap);
      if (!info) return;
      const existing = groups.get(info.key);
      if (existing) {
        existing.count += 1;
      } else {
        groups.set(info.key, { key: info.key, name: info.name, color: info.color, count: 1 });
      }
    });
    return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [entries, questMap]);
}

function ToolsSection({
  entries,
  isLoading,
  onDelete,
  onUpdate,
  questMap,
  onTitleLongPress,
}: {
  entries: JournalTool[];
  isLoading: boolean;
  onDelete: (id: string) => void;
  onUpdate?: (id: string, data: { title: string; sentence: string }) => void;
  questMap: SkillQuestMap;
  // Mantener apretado el título ("N tools") abre "Nueva entrada" para agregar una tool.
  onTitleLongPress?: () => void;
}) {
  const titleLongPress = useLongPress(onTitleLongPress);
  const [viewingEntry, setViewingEntry] = useState<JournalTool | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editSentence, setEditSentence] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [selectedQuestKey, setSelectedQuestKey] = useState<string | null>(null);
  const longPressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const questGroups = useQuestGroups(entries, questMap);
  const filteredEntries = selectedQuestKey === null
    ? entries
    : entries.filter((entry) => entryQuestInfo(entry, questMap)?.key === selectedQuestKey);

  const handleSelectQuest = (key: string | null) => {
    setSelectedQuestKey(key);
    setViewingEntry(null);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">Loading...</div>;
  }

  const handleLeftLongPressStart = (entry: JournalTool) => {
    longPressTimer.current = setTimeout(() => {
      setViewingEntry(entry);
      setEditTitle(entry.title);
      setEditSentence(entry.sentence || "");
      setIsEditMode(false);
    }, 500);
  };

  const handleLeftLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleRightLongPressStart = () => {
    if (!viewingEntry) return;
    longPressTimer.current = setTimeout(() => {
      // Menu is now shown in the dialog
    }, 500);
  };

  const handleRightLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleDelete = () => {
    if (viewingEntry) {
      onDelete(viewingEntry.id);
      setViewingEntry(null);
      setShowDeleteConfirm(false);
    }
  };

  const handleSaveEdit = () => {
    if (viewingEntry && onUpdate && editTitle.trim()) {
      onUpdate(viewingEntry.id, { 
        title: editTitle.trim(), 
        sentence: editSentence.trim() 
      });
      setViewingEntry(null);
      setIsEditMode(false);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="mb-3 pb-2 border-b border-border select-none" {...titleLongPress} data-testid="journal-tools-title">
        <span className="text-xs text-muted-foreground uppercase tracking-wider">
          {filteredEntries.length} tools
        </span>
        <div className="h-px w-8 bg-gradient-to-r from-muted-foreground to-transparent mt-1" />
      </div>

      <QuestFilterTabs groups={questGroups} selectedKey={selectedQuestKey} onSelect={handleSelectQuest} totalCount={entries.length} />

      <div className="flex flex-1 min-h-0 flex-col sm:flex-row gap-5 sm:gap-4">
        <div
          className="w-full sm:w-1/2 flex flex-col bg-secondary/30 rounded border border-border/50 p-3 cursor-pointer min-h-0"
        >
          <ScrollArea className="h-full">
            {filteredEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Wrench className="h-8 w-8 text-muted-foreground/50 mb-3" />
                <p className="text-muted-foreground text-sm">
                  {selectedQuestKey === null ? "No tools yet" : "No hay tools en esta quest todavía"}
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {filteredEntries.map((entry, index) => (
                  <div key={entry.id}>
                    <button
                      onClick={(e) => { e.stopPropagation(); setViewingEntry(entry); setIsEditMode(false); }}
                      onTouchStart={() => handleLeftLongPressStart(entry)}
                      onTouchEnd={handleLeftLongPressEnd}
                      onTouchCancel={handleLeftLongPressEnd}
                      onMouseDown={() => handleLeftLongPressStart(entry)}
                      onMouseUp={handleLeftLongPressEnd}
                      onMouseLeave={handleLeftLongPressEnd}
                      className={`w-full text-left px-3 py-2 rounded text-sm uppercase transition-all cursor-pointer select-none ${
                        viewingEntry?.id === entry.id
                          ? "bg-secondary text-foreground shadow-sm"
                          : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground/80"
                      }`}
                      data-testid={`card-tools-${entry.id}`}
                    >
                      {entry.title}
                    </button>
                    {index < filteredEntries.length - 1 && (
                      <div className="h-px bg-border/30 mx-2" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
        
        <div
          className="w-full sm:w-1/2 h-full flex flex-col bg-secondary/20 rounded border border-border/50 p-4 select-none shadow-[inset_0_2px_4px_rgba(0,0,0,0.15)] dark:shadow-[inset_0_2px_4px_rgba(0,0,0,0.15)]"
        >
          {viewingEntry ? (
            <>
              <div className="border-b border-border/50 pb-2 mb-4 flex-shrink-0 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-medium text-foreground uppercase tracking-wide break-words">{viewingEntry.title}</h3>
                  <div className="h-px w-12 bg-gradient-to-r from-muted-foreground to-transparent mt-2" />
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditTitle(viewingEntry.title);
                      setEditSentence(viewingEntry.sentence || "");
                      setIsEditMode((v) => !v);
                    }}
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {isEditMode ? (
                // Todo lo editable (incluida la etiqueta de la estrategia) queda dentro del panel;
                // si no entra, scrollea con la barra minimalista.
                <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar pr-1 space-y-3">
                  <Input
                    placeholder="Title"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="bg-secondary border-border text-foreground"
                  />
                  <Textarea
                    placeholder="Description"
                    value={editSentence}
                    onChange={(e) => setEditSentence(e.target.value)}
                    rows={3}
                    className="bg-secondary border-border text-foreground resize-none"
                  />
                  <div className="flex gap-2 pt-2">
                    <Button
                      size="sm"
                      onClick={handleSaveEdit}
                      className="bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setIsEditMode(false)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar">
                  {viewingEntry.sentence && (
                    <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{viewingEntry.sentence}</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-muted-foreground/50 text-sm">
              Seleccioná una entrada
            </div>
          )}
        </div>
      </div>

      {/* Delete confirmation dialog */}
      {showDeleteConfirm && viewingEntry && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-4 max-w-sm">
            <p className="text-sm text-muted-foreground mb-4">Delete this tool?</p>
            <div className="flex gap-2">
              <Button 
                size="sm" 
                onClick={handleDelete}
                className="bg-red-500/20 text-red-700 dark:text-red-400 hover:bg-red-500/30 border border-red-500/50"
              >
                Delete
              </Button>
              <Button 
                size="sm" 
                variant="ghost" 
                onClick={() => setShowDeleteConfirm(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// También se usa para la tab "Estrategias" (misma forma que los aprendizajes): `variant`
// cambia solo los textos, el ícono del estado vacío y los data-testid.
// Preguntas: el server devuelve el área/quest (la asignada a mano, o si no la de su nodo) y, si
// la pregunta se pasó a nodo Reflexión, el estado y los registros de ese nodo (ver
// GET /api/journal/questions).
type JournalQuestionEntry = JournalQuestion & {
  reflectionNode?: { status: string; entries: { date: string; time?: string; text: string }[] } | null;
};
type JournalSectionEntry = JournalLearning | JournalDiscovery | JournalStrategy | JournalQuestionEntry;
// La entrada como estrategia (con etiqueta y conteo de usos), o null si es de otra tab.
const strategyOf = (entry: JournalSectionEntry): JournalStrategy | null =>
  "useCount" in entry && "label" in entry ? (entry as JournalStrategy) : null;
// Dónde va el nodo: en el lugar del desbloqueado (se inserta antes de él) o en el primer nodo
// sin nombre del árbol (se le pone el nombre, sin sumar nodos).
type ReflectionNodePlacement = "available" | "unnamed";
type QuestScope = { kind: "area" | "project"; id: string };
type ReflectionNodeScope = QuestScope & { placement: ReflectionNodePlacement };

function QuestScopeSelect({ value, onChange, placeholder }: { value: string; onChange: (key: string) => void; placeholder: string }) {
  const { areas, projects } = useSkillTree();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger data-testid="select-question-scope">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {areas.length > 0 && (
          <SelectGroup>
            <SelectLabel>Áreas</SelectLabel>
            {areas.map((area) => (
              <SelectItem key={area.id} value={`area-${area.id}`}>{area.name}</SelectItem>
            ))}
          </SelectGroup>
        )}
        {projects.length > 0 && (
          <SelectGroup>
            <SelectLabel>Quests</SelectLabel>
            {projects.map((project) => (
              <SelectItem key={project.id} value={`project-${project.id}`}>{project.name}</SelectItem>
            ))}
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  );
}

// "area-<id>" / "project-<id>" (las keys de questMap) -> área/quest.
const parseQuestKey = (key: string): QuestScope => {
  const [kind, ...rest] = key.split("-");
  return { kind: kind as "area" | "project", id: rest.join("-") };
};

const reflectionNodeOf = (entry: JournalSectionEntry) =>
  "reflectionNode" in entry ? entry.reflectionNode ?? null : null;

// Mantener apretado el título de una pregunta: ofrece asignarla a un área/quest (para que se
// categorice) o agregarla como nodo Reflexión en el árbol del área/quest elegida (por defecto,
// la de la pregunta). Una pregunta que ya pasó por un nodo Reflexión solo se puede asignar.
function QuestionActionsDialog({
  entry,
  questMap,
  onClose,
  onAssign,
  onAddAsReflectionNode,
}: {
  entry: JournalQuestionEntry | null;
  questMap: SkillQuestMap;
  onClose: () => void;
  onAssign: (entry: JournalQuestionEntry, scope: QuestScope) => Promise<boolean>;
  onAddAsReflectionNode: (entry: JournalQuestionEntry, scope: ReflectionNodeScope) => Promise<boolean>;
}) {
  const { areas, projects } = useSkillTree();
  const [mode, setMode] = useState<"menu" | "assign" | "node">("menu");
  const [scopeKey, setScopeKey] = useState("");
  const [placement, setPlacement] = useState<ReflectionNodePlacement>("available");
  const [isSaving, setIsSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const canAddNode = !!entry && !reflectionNodeOf(entry);

  useEffect(() => {
    if (!entry) return;
    setMode("menu");
    setScopeKey(entryQuestInfo(entry, questMap)?.key ?? "");
    setFailed(false);
  }, [entry, questMap]);

  // Qué opciones tiene el árbol elegido: un nodo desbloqueado (o, si no hay, uno completado
  // después del cual insertar) y algún nodo sin nombre.
  const { kind: scopeKind, id: scopeId } = parseQuestKey(scopeKey);
  const scopeTree = scopeKind === "area" ? areas.find((a) => a.id === scopeId) : projects.find((p) => p.id === scopeId);
  const sortedSkills = scopeTree ? [...scopeTree.skills].sort(sortByTreeOrder) : [];
  const availableNode = findAvailableNode(sortedSkills);
  const canPlaceAtAvailable = !!availableNode || sortedSkills.some((s) => s.status === "mastered");
  const firstUnnamed = sortedSkills.find(isUnnamedNode);

  useEffect(() => {
    if (placement === "available" && !canPlaceAtAvailable && firstUnnamed) setPlacement("unnamed");
    else if (placement === "unnamed" && !firstUnnamed && canPlaceAtAvailable) setPlacement("available");
  }, [placement, canPlaceAtAvailable, firstUnnamed]);

  const placementOptions: { value: ReflectionNodePlacement; label: string; detail: string; enabled: boolean }[] = [
    {
      value: "available",
      label: "En el lugar del nodo desbloqueado",
      detail: availableNode ? (availableNode.title?.trim() || "Sin nombre") : canPlaceAtAvailable ? "Después del último completado" : "No hay nodo desbloqueado",
      enabled: canPlaceAtAvailable,
    },
    {
      value: "unnamed",
      label: "En el primer nodo sin nombre",
      detail: firstUnnamed ? `Nivel ${firstUnnamed.level}` : "No hay nodos sin nombre",
      enabled: !!firstUnnamed,
    },
  ];
  const canConfirm = !!scopeKey && (mode === "assign" || !!placementOptions.find((o) => o.value === placement)?.enabled);

  const handleConfirm = async () => {
    if (!entry || !canConfirm) return;
    setIsSaving(true);
    const scope = parseQuestKey(scopeKey);
    const ok = mode === "assign"
      ? await onAssign(entry, scope)
      : await onAddAsReflectionNode(entry, { ...scope, placement });
    setIsSaving(false);
    if (ok) onClose();
    else setFailed(true);
  };

  const menuOptions = [
    { mode: "assign" as const, label: "Asignar a un área / quest", detail: entryQuestInfo(entry ?? {}, questMap)?.name ?? "Sin categoría", show: true },
    { mode: "node" as const, label: "Agregar como nodo Reflexión", detail: "En el skill tree del área / quest", show: canAddNode },
  ];

  return (
    <Dialog open={!!entry} onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {mode === "assign" ? "Asignar a un área / quest" : mode === "node" ? "Agregar como nodo Reflexión" : "Pregunta"}
          </DialogTitle>
          <DialogDescription className="break-words">{entry?.title}</DialogDescription>
        </DialogHeader>
        {mode === "menu" ? (
          <div className="space-y-1.5">
            {menuOptions.filter((option) => option.show).map((option) => (
              <button
                key={option.mode}
                type="button"
                onClick={() => setMode(option.mode)}
                className="w-full text-left rounded border border-border/50 px-3 py-2 text-muted-foreground hover:bg-secondary/50 hover:text-foreground transition-colors"
                data-testid={`option-question-${option.mode}`}
              >
                <span className="block text-sm">{option.label}</span>
                <span className="block text-xs text-muted-foreground break-words">{option.detail}</span>
              </button>
            ))}
          </div>
        ) : (
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground uppercase tracking-wide">Área / quest</Label>
          <QuestScopeSelect
            value={scopeKey}
            onChange={setScopeKey}
            placeholder={mode === "assign" ? "Elegí un área o quest" : "Elegí dónde agregarlo"}
          />
          {mode === "node" && scopeKey && (
            <div className="space-y-1.5 pt-2">
              <Label className="text-xs text-muted-foreground uppercase tracking-wide">Dónde</Label>
              {placementOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  disabled={!option.enabled}
                  onClick={() => setPlacement(option.value)}
                  className={cn(
                    "w-full text-left rounded border px-3 py-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
                    placement === option.value && option.enabled
                      ? "border-foreground/40 bg-secondary text-foreground"
                      : "border-border/50 text-muted-foreground hover:bg-secondary/50"
                  )}
                  data-testid={`option-reflection-node-${option.value}`}
                >
                  <span className="block text-sm">{option.label}</span>
                  <span className="block text-xs text-muted-foreground break-words">{option.detail}</span>
                </button>
              ))}
            </div>
          )}
          {failed && (
            <p className="text-xs text-red-600 dark:text-red-400">
              {mode === "assign" ? "No se pudo asignar la pregunta." : "No se pudo crear el nodo en ese árbol."}
            </p>
          )}
        </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={mode === "menu" ? onClose : () => setMode("menu")} disabled={isSaving}>
            {mode === "menu" ? "Cancelar" : "Volver"}
          </Button>
          {mode !== "menu" && (
            <Button onClick={handleConfirm} disabled={!canConfirm || isSaving} data-testid={`button-confirm-question-${mode}`}>
              {mode === "assign" ? (isSaving ? "Guardando..." : "Asignar") : (isSaving ? "Agregando..." : "Agregar nodo")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const ENTRY_SECTION_TEXTS = {
  learnings: { icon: Lightbulb, label: "discoveries", empty: "No learnings yet", deleteQuestion: "Delete this learning?" },
  discoveries: { icon: Telescope, label: "Descubrimientos", empty: "Todavía no hay descubrimientos", deleteQuestion: "¿Borrar este descubrimiento?" },
  strategies: { icon: Split, label: "Estrategias", empty: "Todavía no hay estrategias", deleteQuestion: "¿Borrar esta estrategia?" },
  questions: { icon: HelpCircle, label: "discoveries", empty: "Todavía no hay preguntas", deleteQuestion: "¿Borrar esta pregunta?" },
} as const;

function LearningsSection({
  entries,
  isLoading,
  onDelete,
  onUpdate,
  questMap,
  variant = "learnings",
  onTitleLongPress,
  onAssignQuest,
  onAddAsReflectionNode,
}: {
  entries: JournalSectionEntry[];
  isLoading: boolean;
  onDelete: (id: string) => void;
  onUpdate?: (id: string, data: { title: string; sentence: string; label?: StrategyLabel; areaId?: string | null; projectId?: string | null }) => void;
  questMap: SkillQuestMap;
  variant?: keyof typeof ENTRY_SECTION_TEXTS;
  // Mantener apretado el título ("N discoveries") abre "Nueva entrada" para agregar una de esta tab.
  onTitleLongPress?: () => void;
  // Solo Preguntas: mantener apretada una pregunta de la lista ofrece asignarla a un área/quest
  // o pasarla a nodo Reflexión.
  onAssignQuest?: (entry: JournalQuestionEntry, scope: QuestScope) => Promise<boolean>;
  onAddAsReflectionNode?: (entry: JournalQuestionEntry, scope: ReflectionNodeScope) => Promise<boolean>;
}) {
  const texts = ENTRY_SECTION_TEXTS[variant];
  // Estrategias y Descubrimientos: el área/quest se puede cambiar al editar.
  const canAssignQuestOnEdit = variant === "strategies" || variant === "discoveries";
  const titleLongPress = useLongPress(onTitleLongPress);
  const EmptyIcon = texts.icon;
  const [viewingEntry, setViewingEntry] = useState<JournalSectionEntry | null>(null);
  const [actionsEntry, setActionsEntry] = useState<JournalQuestionEntry | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editSentence, setEditSentence] = useState("");
  // Solo Estrategias: etiqueta (Para intentar / Útil / No útil), editable.
  const [editLabel, setEditLabel] = useState<StrategyLabel>("para-intentar");
  // Solo Estrategias: área/quest ("area-<id>" / "project-<id>"; "" = sin asignar).
  const [editQuestKey, setEditQuestKey] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [selectedQuestKey, setSelectedQuestKey] = useState<string | null>(null);
  const longPressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pregunta pasada a nodo Reflexión: no se muestra hasta que el nodo se completa; después va
  // al final de la lista (debajo de un divisor) con los registros del nodo.
  const visibleEntries = entries.filter((entry) => {
    const node = reflectionNodeOf(entry);
    return !node || node.status === "mastered";
  });
  const questGroups = useQuestGroups(visibleEntries, questMap);
  const filteredEntries = selectedQuestKey === null
    ? visibleEntries
    : visibleEntries.filter((entry) => entryQuestInfo(entry, questMap)?.key === selectedQuestKey);
  const openEntries = filteredEntries.filter((entry) => !reflectionNodeOf(entry));
  const reflectedEntries = filteredEntries.filter((entry) => reflectionNodeOf(entry));

  const handleSelectQuest = (key: string | null) => {
    setSelectedQuestKey(key);
    setViewingEntry(null);
  };

  if (isLoading) {
    return <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">Loading...</div>;
  }

  const handleLeftLongPressStart = (entry: JournalSectionEntry) => {
    longPressTimer.current = setTimeout(() => {
      if (onAssignQuest && onAddAsReflectionNode && "reflectionSkillId" in entry) {
        setActionsEntry(entry);
        return;
      }
      setViewingEntry(entry);
      setEditTitle(entry.title);
      setEditSentence(entry.sentence || "");
      setEditLabel(strategyOf(entry)?.label ?? "para-intentar");
      setEditQuestKey(entryQuestInfo(entry, questMap)?.key ?? "");
      setIsEditMode(false);
    }, 500);
  };

  const handleLeftLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleRightLongPressStart = () => {
    if (!viewingEntry) return;
    longPressTimer.current = setTimeout(() => {
      // Menu is now shown in the dialog
    }, 500);
  };

  const handleRightLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleDelete = () => {
    if (viewingEntry) {
      onDelete(viewingEntry.id);
      setViewingEntry(null);
      setShowDeleteConfirm(false);
    }
  };

  const handleSaveEdit = () => {
    if (viewingEntry && onUpdate && editTitle.trim()) {
      // El área/quest se manda solo si se cambió (si no, sigue saliendo de su nodo).
      const questChanged = canAssignQuestOnEdit && !!editQuestKey && editQuestKey !== (entryQuestInfo(viewingEntry, questMap)?.key ?? "");
      const quest = questChanged ? parseQuestKey(editQuestKey) : null;
      onUpdate(viewingEntry.id, {
        ...(variant === "strategies" ? { label: editLabel } : {}),
        ...(quest ? { areaId: quest.kind === "area" ? quest.id : null, projectId: quest.kind === "project" ? quest.id : null } : {}), 
        title: editTitle.trim(), 
        sentence: editSentence.trim() 
      });
      setViewingEntry(null);
      setIsEditMode(false);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="mb-3 pb-2 border-b border-border select-none" {...titleLongPress} data-testid={`journal-${variant}-title`}>
        <span className="text-xs text-muted-foreground uppercase tracking-wider">
          {filteredEntries.length} {texts.label}
        </span>
        <div className="h-px w-8 bg-gradient-to-r from-muted-foreground to-transparent mt-1" />
      </div>

      <QuestFilterTabs groups={questGroups} selectedKey={selectedQuestKey} onSelect={handleSelectQuest} totalCount={visibleEntries.length} />

      <div className="flex flex-1 min-h-0 flex-col sm:flex-row gap-5 sm:gap-4">
        <div
          className="w-full sm:w-1/2 flex flex-col bg-secondary/30 rounded border border-border/50 p-3 cursor-pointer min-h-0"
        >
          <ScrollArea className="h-full">
            {filteredEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <EmptyIcon className="h-8 w-8 text-muted-foreground/50 mb-3" />
                <p className="text-muted-foreground text-sm">
                  {selectedQuestKey === null ? texts.empty : `No hay ${texts.label.toLowerCase()} en esta quest todavía`}
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {[openEntries, reflectedEntries].map((group, groupIndex) => group.length > 0 && (
                  <React.Fragment key={groupIndex}>
                    {groupIndex === 1 && openEntries.length > 0 && (
                      <div className="h-px bg-border my-3" data-testid={`divider-${variant}-reflected`} />
                    )}
                    {group.map((entry, index) => (
                      <div key={entry.id}>
                        <button
                          onClick={(e) => { e.stopPropagation(); setViewingEntry(entry); setIsEditMode(false); }}
                          onTouchStart={() => handleLeftLongPressStart(entry)}
                          onTouchEnd={handleLeftLongPressEnd}
                          onTouchCancel={handleLeftLongPressEnd}
                          onMouseDown={() => handleLeftLongPressStart(entry)}
                          onMouseUp={handleLeftLongPressEnd}
                          onMouseLeave={handleLeftLongPressEnd}
                          className={`w-full text-left px-3 py-2 rounded text-sm uppercase transition-all cursor-pointer select-none ${
                            viewingEntry?.id === entry.id
                              ? "bg-secondary text-foreground shadow-sm"
                              : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground/80"
                          }`}
                          data-testid={`card-${variant}-${entry.id}`}
                        >
                          {strategyOf(entry) ? (
                            <span className="flex items-center justify-between gap-2">
                              <span className="min-w-0 break-words">{entry.title}</span>
                              <StrategyCountBadge label={strategyOf(entry)!.label} count={strategyOf(entry)!.useCount} className="shrink-0" />
                            </span>
                          ) : entry.title}
                        </button>
                        {index < group.length - 1 && (
                          <div className="h-px bg-border/30 mx-2" />
                        )}
                      </div>
                    ))}
                  </React.Fragment>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        <div
          className="w-full sm:w-1/2 h-full min-h-0 overflow-hidden flex flex-col bg-secondary/20 rounded border border-border/50 p-4 select-none shadow-[inset_0_2px_4px_rgba(0,0,0,0.15)] dark:shadow-[inset_0_2px_4px_rgba(0,0,0,0.15)]"
        >
          {viewingEntry ? (
            <>
              <div className="border-b border-border/50 pb-2 mb-4 flex-shrink-0 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-medium text-foreground uppercase tracking-wide break-words">{viewingEntry.title}</h3>
                  {strategyOf(viewingEntry) && (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <StrategyLabelTag label={strategyOf(viewingEntry)!.label} />
                      <span className="text-[11px] text-muted-foreground">
                        {strategyOf(viewingEntry)!.useCount} {strategyOf(viewingEntry)!.useCount === 1 ? "uso" : "usos"}
                      </span>
                    </div>
                  )}
                  <div className="h-px w-12 bg-gradient-to-r from-muted-foreground to-transparent mt-2" />
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditTitle(viewingEntry.title);
                      setEditSentence(viewingEntry.sentence || "");
                      setEditLabel(strategyOf(viewingEntry)?.label ?? "para-intentar");
                      setEditQuestKey(entryQuestInfo(viewingEntry, questMap)?.key ?? "");
                      setIsEditMode((v) => !v);
                    }}
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {isEditMode ? (
                // Todo lo editable (incluida la etiqueta de la estrategia) queda dentro del panel;
                // si no entra, scrollea con la barra minimalista.
                <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar pr-1 space-y-3">
                  <Input
                    placeholder="Title"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="bg-secondary border-border text-foreground"
                  />
                  <Textarea
                    placeholder="Description"
                    value={editSentence}
                    onChange={(e) => setEditSentence(e.target.value)}
                    rows={3}
                    className="bg-secondary border-border text-foreground resize-none"
                  />
                  {canAssignQuestOnEdit && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-muted-foreground uppercase tracking-wide">Área o quest</p>
                      <QuestScopeSelect value={editQuestKey} onChange={setEditQuestKey} placeholder="Sin área/quest" />
                    </div>
                  )}
                  {variant === "strategies" && (
                    <StrategyLabelPicker value={editLabel} onChange={setEditLabel} testIdPrefix="journal-strategy-edit-label" />
                  )}
                  <div className="flex gap-2 pt-2">
                    <Button
                      size="sm"
                      onClick={handleSaveEdit}
                      className="bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setIsEditMode(false)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar">
                  {viewingEntry.sentence && (
                    <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{viewingEntry.sentence}</p>
                  )}
                  {(reflectionNodeOf(viewingEntry)?.entries.length ?? 0) > 0 && (
                    <div className="mt-4 pt-3 border-t border-border/50 space-y-3">
                      <span className="text-xs text-muted-foreground uppercase tracking-wider">Registros</span>
                      {reflectionNodeOf(viewingEntry)!.entries.map((record, i) => (
                        <div key={i}>
                          <span className="text-[11px] text-muted-foreground/70">{record.date}{record.time && ` · ${record.time}`}</span>
                          <p className="text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap break-words">{record.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-muted-foreground/50 text-sm">
              Seleccioná una entrada
            </div>
          )}
        </div>
      </div>

      {/* Delete confirmation dialog */}
      {showDeleteConfirm && viewingEntry && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-4 max-w-sm">
            <p className="text-sm text-muted-foreground mb-4">{texts.deleteQuestion}</p>
            <div className="flex gap-2">
              <Button 
                size="sm" 
                onClick={handleDelete}
                className="bg-red-500/20 text-red-700 dark:text-red-400 hover:bg-red-500/30 border border-red-500/50"
              >
                Delete
              </Button>
              <Button 
                size="sm" 
                variant="ghost" 
                onClick={() => setShowDeleteConfirm(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {onAssignQuest && onAddAsReflectionNode && (
        <QuestionActionsDialog
          entry={actionsEntry}
          questMap={questMap}
          onClose={() => setActionsEntry(null)}
          onAssign={onAssignQuest}
          onAddAsReflectionNode={async (entry, scope) => {
            const ok = await onAddAsReflectionNode(entry, scope);
            if (ok && viewingEntry?.id === entry.id) setViewingEntry(null);
            return ok;
          }}
        />
      )}

    </div>
  );
}

interface ProfileEntry {
  id: string;
  name: string;
  description: string;
  experienceIds?: string[];
}

function ProfileSection() {
  const queryClient = useQueryClient();
  const { areas, mainQuests, sideQuests } = useSkillTree();
  const allProjects = [...mainQuests, ...sideQuests];
  const [profileMission, setProfileMission] = useState("");
  const [profileAbout, setProfileAbout] = useState("");
  const [activeTab, setActiveTab] = useState("mission");
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  
  // For list-based entries (values and likes)
  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedEntry, setSelectedEntry] = useState<ProfileEntry | null>(null);
  const [viewingEntry, setViewingEntry] = useState<ProfileEntry | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [extraInfo, setExtraInfo] = useState("");
  
  // For area/project selection in experiences and contributions
  const [selectedSourceType, setSelectedSourceType] = useState<"area" | "project" | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  // Vínculo directo experiencia <-> contribución (lo guarda la contribución en experienceIds).
  // `linkExperienceIds`: experiencias elegidas al editar una contribución.
  // `linkContributionIds`: contribuciones elegidas al editar una experiencia.
  const [linkExperienceIds, setLinkExperienceIds] = useState<string[]>([]);
  const [linkContributionIds, setLinkContributionIds] = useState<string[]>([]);
  
  const longPressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: profile, isLoading: profileLoading } = useQuery<{ user: { profileMission: string; profileAbout: string } }>({
    queryKey: ["/api/me"],
    queryFn: async () => {
      const res = await fetch("/api/me");
      return res.json();
    },
  });

  const { data: profileValues = [], isLoading: valuesLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/values"],
    queryFn: async () => {
      const res = await fetch("/api/profile/values");
      return res.json();
    },
  });

  const { data: profileLikes = [], isLoading: likesLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/likes"],
    queryFn: async () => {
      const res = await fetch("/api/profile/likes");
      return res.json();
    },
  });

  useEffect(() => {
    if (profile?.user) {
      setProfileMission(profile.user.profileMission || "");
      setProfileAbout(profile.user.profileAbout || "");
    }
  }, [profile]);

  const updateProfile = useMutation({
    mutationFn: async (data: { profileMission?: string; profileAbout?: string }) => {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/me"] });
      setIsEditing(false);
    },
  });

  const createValue = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await fetch("/api/profile/values", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/values"] });
      setIsAdding(false);
      setName("");
      setDescription("");
    },
  });

  const updateValue = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string } }) => {
      const res = await fetch(`/api/profile/values/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/values"] });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteValue = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/values/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/values"] });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const createLike = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await fetch("/api/profile/likes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/likes"] });
      setIsAdding(false);
      setName("");
      setDescription("");
    },
  });

  const updateLike = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string } }) => {
      const res = await fetch(`/api/profile/likes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/likes"] });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteLike = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/likes/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/likes"] });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const { data: profileMissions = [], isLoading: missionsLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/missions"],
    queryFn: async () => {
      const res = await fetch("/api/profile/missions");
      return res.json();
    },
  });

  const { data: profileAboutEntries = [], isLoading: aboutEntriesLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/about"],
    queryFn: async () => {
      const res = await fetch("/api/profile/about");
      return res.json();
    },
  });

  const { data: profileConcepts = [], isLoading: conceptsLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/concepts"],
    queryFn: async () => {
      const res = await fetch("/api/profile/concepts");
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
  });

  const { data: profileLimitingBeliefs = [], isLoading: limitingBeliefsLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/limiting-beliefs"],
    queryFn: async () => {
      const res = await fetch("/api/profile/limiting-beliefs");
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
  });

  const { data: profileExperiences = [], isLoading: experiencesLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/experiences"],
    queryFn: async () => {
      const res = await fetch("/api/profile/experiences");
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
  });

  const { data: profileContributions = [], isLoading: contributionsLoading } = useQuery<ProfileEntry[]>({
    queryKey: ["/api/profile/contributions"],
    queryFn: async () => {
      const res = await fetch("/api/profile/contributions");
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    },
  });

  const createMission = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await fetch("/api/profile/missions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/missions"] });
      setIsAdding(false);
      setName("");
      setDescription("");
    },
  });

  const updateMission = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string } }) => {
      const res = await fetch(`/api/profile/missions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/missions"] });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteMission = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/missions/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/missions"] });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const createAboutEntry = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await fetch("/api/profile/about", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/about"] });
      setIsAdding(false);
      setName("");
      setDescription("");
    },
  });

  const updateAboutEntry = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string } }) => {
      const res = await fetch(`/api/profile/about/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/about"] });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteAboutEntry = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/about/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/about"] });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const createConcept = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await fetch("/api/profile/concepts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/concepts"] });
      setIsAdding(false);
      setName("");
      setDescription("");
    },
  });

  const updateConcept = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string } }) => {
      const res = await fetch(`/api/profile/concepts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/concepts"] });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteConcept = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/concepts/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/concepts"] });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const createLimitingBelief = useMutation({
    mutationFn: async (data: { name: string; description: string }) => {
      const res = await fetch("/api/profile/limiting-beliefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/limiting-beliefs"] });
      setIsAdding(false);
      setName("");
      setDescription("");
    },
  });

  const updateLimitingBelief = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string } }) => {
      const res = await fetch(`/api/profile/limiting-beliefs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/limiting-beliefs"] });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteLimitingBelief = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/limiting-beliefs/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/limiting-beliefs"] });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const createExperience = useMutation({
    mutationFn: async (data: { name: string; description: string; areaId?: string | null; projectId?: string | null }) => {
      const res = await fetch("/api/profile/experiences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ message: "Error al crear experiencia" }));
        throw new Error(error.message || "Error al crear experiencia");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/experiences"] });
      // Also invalidate by-source queries for ViewSourceDialog
      queryClient.invalidateQueries({ predicate: (query) => 
        (query.queryKey[0] as string)?.startsWith?.("/api/profile/experiences/by-source")
      });
      setIsAdding(false);
      setName("");
      setDescription("");
      setSelectedSourceType(null);
      setSelectedSourceId(null);
    },
    onError: (error: Error) => {
      console.error("Error creating experience:", error.message);
      // Keep dialog open so user can retry
    },
  });

  const updateExperience = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string; areaId?: string | null; projectId?: string | null } }) => {
      const res = await fetch(`/api/profile/experiences/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/experiences"] });
      // Also invalidate by-source queries for ViewSourceDialog
      queryClient.invalidateQueries({ predicate: (query) => 
        (query.queryKey[0] as string)?.startsWith?.("/api/profile/experiences/by-source")
      });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteExperience = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/experiences/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/experiences"] });
      // Also invalidate by-source queries for ViewSourceDialog
      queryClient.invalidateQueries({ predicate: (query) => 
        (query.queryKey[0] as string)?.startsWith?.("/api/profile/experiences/by-source")
      });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const createContribution = useMutation({
    mutationFn: async (data: { name: string; description: string; areaId?: string | null; projectId?: string | null; experienceIds?: string[] }) => {
      const res = await fetch("/api/profile/contributions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/contributions"] });
      // Also invalidate by-source queries for ViewSourceDialog
      queryClient.invalidateQueries({ predicate: (query) => 
        (query.queryKey[0] as string)?.startsWith?.("/api/profile/contributions/by-source")
      });
      setIsAdding(false);
      setName("");
      setDescription("");
      setSelectedSourceType(null);
      setSelectedSourceId(null);
    },
  });

  const updateContribution = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name?: string; description?: string; areaId?: string | null; projectId?: string | null; experienceIds?: string[] } }) => {
      const res = await fetch(`/api/profile/contributions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/contributions"] });
      // Also invalidate by-source queries for ViewSourceDialog
      queryClient.invalidateQueries({ predicate: (query) => 
        (query.queryKey[0] as string)?.startsWith?.("/api/profile/contributions/by-source")
      });
      setSelectedEntry(null);
      setIsEditMode(false);
    },
  });

  const deleteContribution = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/profile/contributions/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/contributions"] });
      // Also invalidate by-source queries for ViewSourceDialog
      queryClient.invalidateQueries({ predicate: (query) => 
        (query.queryKey[0] as string)?.startsWith?.("/api/profile/contributions/by-source")
      });
      setSelectedEntry(null);
      setShowDeleteConfirm(false);
    },
  });

  const tabs = [
    { id: "mission", label: "Misión", title: "MI MISIÓN" },
    { id: "values", label: "Valores", title: "MIS VALORES" },
    { id: "likes", label: "Gustos", title: "LO QUE ME GUSTA" },
    { id: "about", label: "Sobre mí", title: "SOBRE MÍ" },
    { id: "concepts", label: "Conceptos", title: "CONCEPTOS" },
    { id: "limitingBeliefs", label: "Creencias limitantes", title: "CREENCIAS LIMITANTES" },
    { id: "experiences", label: "Experiencias", title: "MIS EXPERIENCIAS" },
    { id: "contributions", label: "Contribución", title: "MIS CONTRIBUCIONES" },
  ];

  const currentTab = tabs.find(t => t.id === activeTab) || tabs[0];
  const currentEntries = activeTab === "values" ? profileValues : 
                        activeTab === "likes" ? profileLikes : 
                        activeTab === "mission" ? profileMissions : 
                        // Las entradas "__..." son almacenamiento interno (casa, logros manuales), no "Sobre mí".
                        activeTab === "about" ? profileAboutEntries.filter((e) => !e.name?.startsWith("__")) :
                        activeTab === "concepts" ? profileConcepts :
                        activeTab === "limitingBeliefs" ? profileLimitingBeliefs :
                        activeTab === "experiences" ? profileExperiences :
                        profileContributions;

  // Sincroniza el vínculo experiencia<->contribución desde el formulario de experiencia.
  // La contribución guarda el array `experienceIds`, así que actualizamos cada contribución afectada.
  const syncContributionExperienceLinks = async (experienceId: string, nextContributionIds: string[]) => {
    const changed = profileContributions.filter((c) => {
      const linked = (c.experienceIds || []).includes(experienceId);
      const shouldBeLinked = nextContributionIds.includes(c.id);
      return linked !== shouldBeLinked;
    });
    if (changed.length === 0) return;
    await Promise.all(
      changed.map((c) => {
        const current = c.experienceIds || [];
        const next = nextContributionIds.includes(c.id)
          ? [...current, experienceId]
          : current.filter((id) => id !== experienceId);
        return fetch(`/api/profile/contributions/${c.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ experienceIds: next }),
        });
      })
    );
    queryClient.invalidateQueries({ queryKey: ["/api/profile/contributions"] });
    queryClient.invalidateQueries({ predicate: (query) =>
      (query.queryKey[0] as string)?.startsWith?.("/api/profile/contributions/by-source")
    });
  };

  const handleAddNew = async () => {
    if (!name.trim()) return;
    if (activeTab === "values") {
      createValue.mutate({ name: name.trim(), description: description.trim() });
    } else if (activeTab === "likes") {
      createLike.mutate({ name: name.trim(), description: description.trim() });
    } else if (activeTab === "mission") {
      createMission.mutate({ name: name.trim(), description: description.trim() });
    } else if (activeTab === "about") {
      createAboutEntry.mutate({ name: name.trim(), description: description.trim() });
    } else if (activeTab === "concepts") {
      createConcept.mutate({ name: name.trim().toUpperCase(), description: description.trim() });
    } else if (activeTab === "limitingBeliefs") {
      createLimitingBelief.mutate({ name: name.trim().toUpperCase(), description: description.trim() });
    } else if (activeTab === "experiences") {
      const created = await createExperience.mutateAsync({
        name: name.trim(),
        description: description.trim(),
        areaId: selectedSourceType === "area" ? selectedSourceId : null,
        projectId: selectedSourceType === "project" ? selectedSourceId : null,
      });
      if (created?.id) await syncContributionExperienceLinks(created.id, linkContributionIds);
    } else if (activeTab === "contributions") {
      createContribution.mutate({
        name: name.trim(),
        description: description.trim(),
        areaId: selectedSourceType === "area" ? selectedSourceId : null,
        projectId: selectedSourceType === "project" ? selectedSourceId : null,
        experienceIds: linkExperienceIds,
      });
    }
  };

  const handleSaveEdit = () => {
    if (!selectedEntry || !name.trim()) return;
    if (activeTab === "values") {
      updateValue.mutate({ id: selectedEntry.id, data: { name: name.trim(), description: description.trim() } });
    } else if (activeTab === "likes") {
      updateLike.mutate({ id: selectedEntry.id, data: { name: name.trim(), description: description.trim() } });
    } else if (activeTab === "mission") {
      updateMission.mutate({ id: selectedEntry.id, data: { name: name.trim(), description: description.trim() } });
    } else if (activeTab === "about") {
      updateAboutEntry.mutate({ id: selectedEntry.id, data: { name: name.trim(), description: description.trim() } });
    } else if (activeTab === "concepts") {
      updateConcept.mutate({ id: selectedEntry.id, data: { name: name.trim().toUpperCase(), description: description.trim() } });
    } else if (activeTab === "limitingBeliefs") {
      updateLimitingBelief.mutate({ id: selectedEntry.id, data: { name: name.trim().toUpperCase(), description: description.trim() } });
    } else if (activeTab === "experiences") {
      const experienceId = selectedEntry.id;
      updateExperience.mutate({ id: experienceId, data: {
        name: name.trim(),
        description: description.trim(),
        areaId: selectedSourceType === "area" ? selectedSourceId : null,
        projectId: selectedSourceType === "project" ? selectedSourceId : null,
      } });
      void syncContributionExperienceLinks(experienceId, linkContributionIds);
    } else if (activeTab === "contributions") {
      updateContribution.mutate({ id: selectedEntry.id, data: {
        name: name.trim(),
        description: description.trim(),
        areaId: selectedSourceType === "area" ? selectedSourceId : null,
        projectId: selectedSourceType === "project" ? selectedSourceId : null,
        experienceIds: linkExperienceIds,
      } });
    }
  };

  const handleDelete = () => {
    if (!selectedEntry) return;
    if (activeTab === "values") {
      deleteValue.mutate(selectedEntry.id);
    } else if (activeTab === "likes") {
      deleteLike.mutate(selectedEntry.id);
    } else if (activeTab === "mission") {
      deleteMission.mutate(selectedEntry.id);
    } else if (activeTab === "about") {
      deleteAboutEntry.mutate(selectedEntry.id);
    } else if (activeTab === "concepts") {
      deleteConcept.mutate(selectedEntry.id);
    } else if (activeTab === "limitingBeliefs") {
      deleteLimitingBelief.mutate(selectedEntry.id);
    } else if (activeTab === "experiences") {
      deleteExperience.mutate(selectedEntry.id);
    } else if (activeTab === "contributions") {
      deleteContribution.mutate(selectedEntry.id);
    }
  };

  const handleAddExtraInfo = () => {
    if (!selectedEntry || !extraInfo.trim()) return;
    const now = new Date();
    const day = String(now.getDate()).padStart(2, "0");
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const year = now.getFullYear();
    const newBlock = `${day}/${month}/${year}\n${extraInfo.trim()}`;
    const newDesc = selectedEntry.description
      ? `${selectedEntry.description}\n\n${newBlock}`
      : newBlock;
    if (activeTab === "values") {
      updateValue.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    } else if (activeTab === "likes") {
      updateLike.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    } else if (activeTab === "mission") {
      updateMission.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    } else if (activeTab === "about") {
      updateAboutEntry.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    } else if (activeTab === "concepts") {
      updateConcept.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    } else if (activeTab === "limitingBeliefs") {
      updateLimitingBelief.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    } else if (activeTab === "experiences") {
      updateExperience.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    } else if (activeTab === "contributions") {
      updateContribution.mutate({ id: selectedEntry.id, data: { description: newDesc } });
    }
    setExtraInfo("");
  };

  const handleCloseDialog = () => {
    setSelectedEntry(null);
    setIsEditMode(false);
    setShowDeleteConfirm(false);
    setName("");
    setDescription("");
    setExtraInfo("");
    setSelectedSourceType(null);
    setSelectedSourceId(null);
    setLinkExperienceIds([]);
    setLinkContributionIds([]);
  };

  const handleTextLongPressStart = () => {
    setEditValue(currentTab.id === "mission" ? profileMission : profileAbout);
    setIsEditing(true);
  };

  const handleTextLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleLeftLongPressStart = () => {
    longPressTimer.current = setTimeout(() => {
      setName("");
      setDescription("");
      setLinkExperienceIds([]);
      setLinkContributionIds([]);
      setIsAdding(true);
    }, 500);
  };

  const handleLeftLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleRightLongPressStart = () => {
    if (!viewingEntry) return;
    longPressTimer.current = setTimeout(() => {
      setSelectedEntry(viewingEntry);
      setName(viewingEntry.name);
      setDescription(viewingEntry.description);
      // Initialize source type and id for experiences/contributions
      const entry = viewingEntry as any;
      if (entry.areaId) {
        setSelectedSourceType("area");
        setSelectedSourceId(entry.areaId);
      } else if (entry.projectId) {
        setSelectedSourceType("project");
        setSelectedSourceId(entry.projectId);
      } else {
        setSelectedSourceType(null);
        setSelectedSourceId(null);
      }
      // Initialize experience <-> contribution links
      if (activeTab === "contributions") {
        setLinkExperienceIds(entry.experienceIds || []);
      } else if (activeTab === "experiences") {
        setLinkContributionIds(
          profileContributions
            .filter((c) => (c.experienceIds || []).includes(entry.id))
            .map((c) => c.id)
        );
      }
    }, 500);
  };

  const handleRightLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const getTabLabel = (id: string) => {
    switch (id) {
      case "mission": return "Misión";
      case "values": return "Valor";
      case "likes": return "Gusto";
      case "about": return "Sobre mí";
      case "concepts": return "Concepto";
      case "limitingBeliefs": return "Creencia limitante";
      case "experiences": return "Experiencia";
      case "contributions": return "Contribución";
      default: return "Entrada";
    }
  };

  const getTabPlural = (id: string) => {
    switch (id) {
      case "mission": return "misiones";
      case "values": return "valores";
      case "likes": return "gustos";
      case "about": return "entradas";
      case "concepts": return "conceptos";
      case "limitingBeliefs": return "creencias limitantes";
      case "experiences": return "experiencias";
      case "contributions": return "contribuciones";
      default: return "entradas";
    }
  };

  if (profileLoading || valuesLoading || likesLoading || missionsLoading || aboutEntriesLoading || conceptsLoading || limitingBeliefsLoading || experiencesLoading || contributionsLoading) {
    return <div className="text-muted-foreground text-sm">Cargando...</div>;
  }

  return (
    <div className="h-full flex flex-col min-w-0 overflow-hidden">
      {/* Add entry dialog for mission/values/likes/about */}
      <Dialog open={isAdding} onOpenChange={(open) => !open && setIsAdding(false)}>
        <DialogContent className="sm:max-w-md bg-popover border border-border">
          <VisuallyHidden>
            <DialogTitle>Agregar {getTabLabel(activeTab)}</DialogTitle>
          </VisuallyHidden>

          <div className="space-y-4">
            <div className="border-b border-border/50 pb-2">
              <h3 className="font-medium text-foreground">Agregar {getTabLabel(activeTab)}</h3>
              <div className="h-px w-8 bg-gradient-to-r from-muted-foreground to-transparent mt-1" />
            </div>
            <Input
              placeholder="NOMBRE"
              value={name}
              onChange={(e) => setName(e.target.value.toUpperCase())}
              className="uppercase bg-muted border-border text-foreground placeholder:text-muted-foreground"
              data-testid={`input-profile-${activeTab}-name`}
            />
            <Textarea
              placeholder="Descripción"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="bg-muted border-border text-foreground placeholder:text-muted-foreground resize-none"
              data-testid={`input-profile-${activeTab}-description`}
            />
            {(activeTab === "experiences" || activeTab === "contributions") && (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Área o Quest (opcional)</Label>
                <Select
                  value={selectedSourceType && selectedSourceId ? `${selectedSourceType}:${selectedSourceId}` : "none"}
                  onValueChange={(value) => {
                    if (value === "none") {
                      setSelectedSourceType(null);
                      setSelectedSourceId(null);
                    } else {
                      const [type, id] = value.split(":");
                      setSelectedSourceType(type as "area" | "project");
                      setSelectedSourceId(id);
                    }
                  }}
                >
                  <SelectTrigger className="bg-muted border-border text-foreground">
                    <SelectValue placeholder="Sin asignar" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border max-h-60 overflow-y-auto">
                    <SelectItem value="none" className="text-muted-foreground">Sin asignar</SelectItem>
                    {areas.length > 0 && (
                      <SelectGroup>
                        <SelectLabel className="text-muted-foreground">Áreas</SelectLabel>
                        {areas.map((area: Area) => (
                          <SelectItem key={area.id} value={`area:${area.id}`} className="text-foreground">
                            {area.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    {allProjects.length > 0 && (
                      <SelectGroup>
                        <SelectLabel className="text-muted-foreground">Quests</SelectLabel>
                        {allProjects.map((project) => (
                          <SelectItem key={project.id} value={`project:${project.id}`} className="text-foreground">
                            {project.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}
            {activeTab === "contributions" && (
              <EntryLinkPicker
                label="Experiencias vinculadas"
                options={profileExperiences}
                value={linkExperienceIds}
                onChange={setLinkExperienceIds}
                emptyLabel="No hay experiencias todavía"
              />
            )}
            {activeTab === "experiences" && (
              <EntryLinkPicker
                label="Contribuciones vinculadas"
                options={profileContributions}
                value={linkContributionIds}
                onChange={setLinkContributionIds}
                emptyLabel="No hay contribuciones todavía"
              />
            )}
            <div className="flex gap-2 pt-2">
              <Button size="sm" onClick={handleAddNew} className="bg-secondary hover:bg-secondary/80 text-foreground">
                Agregar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setIsAdding(false)} className="text-muted-foreground hover:text-foreground">
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit entry dialog for values/likes */}
      <Dialog open={!!selectedEntry} onOpenChange={(open) => !open && handleCloseDialog()}>
        <DialogContent className="sm:max-w-md bg-popover border border-border">
          <VisuallyHidden>
            <DialogTitle>{selectedEntry?.name}</DialogTitle>
          </VisuallyHidden>

          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-border/50 pb-2">
              <div>
                <h3 className="font-medium text-foreground uppercase">{selectedEntry?.name}</h3>
                <div className="h-px w-8 bg-gradient-to-r from-muted-foreground to-transparent mt-1" />
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setIsEditMode(!isEditMode)} className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground">
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowDeleteConfirm(true)} className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {selectedEntry?.description && !isEditMode && (
              <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{selectedEntry.description}</p>
            )}

            {!isEditMode ? (
              <div className="flex gap-2">
                <Input
                  placeholder="Agregar más info..."
                  value={extraInfo}
                  onChange={(e) => setExtraInfo(e.target.value)}
                  className="flex-1 bg-muted border-border text-foreground placeholder:text-muted-foreground"
                />
                <Button size="sm" variant="ghost" onClick={handleAddExtraInfo} disabled={!extraInfo.trim()} className="text-muted-foreground hover:text-foreground">
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <Input
                  placeholder="NOMBRE"
                  value={name}
                  onChange={(e) => setName(e.target.value.toUpperCase())}
                  className="uppercase bg-muted border-border text-foreground placeholder:text-muted-foreground"
                />
                <Textarea
                  placeholder="Descripción"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="bg-muted border-border text-foreground placeholder:text-muted-foreground resize-none"
                />
                {(activeTab === "experiences" || activeTab === "contributions") && (
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Área o Quest (opcional)</Label>
                    <Select
                      value={selectedSourceType && selectedSourceId ? `${selectedSourceType}:${selectedSourceId}` : "none"}
                      onValueChange={(value) => {
                        if (value === "none") {
                          setSelectedSourceType(null);
                          setSelectedSourceId(null);
                        } else {
                          const [type, id] = value.split(":");
                          setSelectedSourceType(type as "area" | "project");
                          setSelectedSourceId(id);
                        }
                      }}
                    >
                      <SelectTrigger className="bg-muted border-border text-foreground">
                        <SelectValue placeholder="Sin asignar" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border max-h-60 overflow-y-auto">
                        <SelectItem value="none" className="text-muted-foreground">Sin asignar</SelectItem>
                        {areas.length > 0 && (
                          <SelectGroup>
                            <SelectLabel className="text-muted-foreground">Áreas</SelectLabel>
                            {areas.map((area: Area) => (
                              <SelectItem key={area.id} value={`area:${area.id}`} className="text-foreground">
                                {area.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        )}
                        {allProjects.length > 0 && (
                          <SelectGroup>
                            <SelectLabel className="text-muted-foreground">Quests</SelectLabel>
                            {allProjects.map((project) => (
                              <SelectItem key={project.id} value={`project:${project.id}`} className="text-foreground">
                                {project.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {activeTab === "contributions" && (
                  <EntryLinkPicker
                    label="Experiencias vinculadas"
                    options={profileExperiences}
                    value={linkExperienceIds}
                    onChange={setLinkExperienceIds}
                    emptyLabel="No hay experiencias todavía"
                  />
                )}
                {activeTab === "experiences" && (
                  <EntryLinkPicker
                    label="Contribuciones vinculadas"
                    options={profileContributions}
                    value={linkContributionIds}
                    onChange={setLinkContributionIds}
                    emptyLabel="No hay contribuciones todavía"
                  />
                )}
                <div className="flex gap-2">
                  <Button size="sm" onClick={handleSaveEdit} className="bg-secondary hover:bg-secondary/80 text-foreground">
                    Guardar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setIsEditMode(false)} className="text-muted-foreground hover:text-foreground">
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </div>

          {showDeleteConfirm && (
            <div className="pt-4 border-t border-border mt-4">
              <p className="text-sm text-muted-foreground mb-3">¿Eliminar esta entrada?</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={handleDelete} className="bg-destructive/20 hover:bg-destructive/30 text-destructive">
                  Eliminar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowDeleteConfirm(false)} className="text-muted-foreground hover:text-foreground">
                  Cancelar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <div className="flex w-full border-b border-border mb-3 overflow-x-auto scrollbar-hide">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => { setActiveTab(tab.id); setViewingEntry(null); }}
            className={`shrink-0 px-2 py-1.5 text-xs transition-colors border-b-2 -mb-[1px] whitespace-nowrap ${
              activeTab === tab.id
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mb-3 pb-2 border-b border-border/50">
        <span className="text-xs text-muted-foreground uppercase tracking-wider">
          {currentEntries.length} {getTabPlural(activeTab)}
        </span>
        <div className="h-px w-8 bg-gradient-to-r from-muted-foreground to-transparent mt-1" />
      </div>

      <div className="flex flex-1 min-h-0 flex-col sm:flex-row gap-5 sm:gap-3">
        <div
          className="w-full sm:w-1/2 h-full bg-muted/30 rounded border border-border/50 p-3 cursor-pointer select-none shadow-[inset_0_2px_4px_rgba(0,0,0,0.2)]"
          onTouchStart={handleLeftLongPressStart}
          onTouchEnd={handleLeftLongPressEnd}
          onTouchCancel={handleLeftLongPressEnd}
          onMouseDown={handleLeftLongPressStart}
          onMouseUp={handleLeftLongPressEnd}
          onMouseLeave={handleLeftLongPressEnd}
        >
          <ScrollArea className="h-full">
            {currentEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <p className="text-muted-foreground text-sm">
                  No hay {getTabPlural(activeTab)} aún
                </p>
                <p className="text-muted-foreground/70 text-xs mt-2">Mantené presionado para agregar</p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {currentEntries.map((entry, index) => (
                  <div key={entry.id}>
                    <button
                      onClick={(e) => { e.stopPropagation(); setViewingEntry(entry); }}
                      className={`w-full text-left px-3 py-2 rounded text-sm uppercase transition-all cursor-pointer select-none ${
                        viewingEntry?.id === entry.id
                          ? "bg-secondary text-foreground shadow-sm"
                          : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
                      }`}
                      data-testid={`card-profile-${activeTab}-${entry.id}`}
                    >
                      {entry.name}
                    </button>
                    {index < currentEntries.length - 1 && (
                      <div className="h-px bg-border/30 mx-2" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        <div
          className="w-full sm:w-1/2 h-full bg-muted/20 rounded border border-border/50 p-4 cursor-pointer select-none shadow-[inset_0_2px_4px_rgba(0,0,0,0.15)]"
          onTouchStart={handleRightLongPressStart}
          onTouchEnd={handleRightLongPressEnd}
          onTouchCancel={handleRightLongPressEnd}
          onMouseDown={handleRightLongPressStart}
          onMouseUp={handleRightLongPressEnd}
          onMouseLeave={handleRightLongPressEnd}
        >
          <ScrollArea className="h-full">
            {viewingEntry ? (
              <div className="space-y-4">
                <div className="border-b border-border/50 pb-2">
                  <h3 className="font-medium text-foreground uppercase tracking-wide">{viewingEntry.name}</h3>
                  <div className="h-px w-12 bg-gradient-to-r from-muted-foreground to-transparent mt-2" />
                </div>
                {viewingEntry.description && (
                  <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{viewingEntry.description}</p>
                )}
                {activeTab === "contributions" && (() => {
                  const linked = profileExperiences.filter((e) => (viewingEntry.experienceIds || []).includes(e.id));
                  return (
                    <div className="pt-1">
                      <p className="text-xs font-medium text-muted-foreground mb-1">Experiencias vinculadas</p>
                      {linked.length === 0 ? (
                        <p className="text-xs text-muted-foreground/70">Ninguna</p>
                      ) : (
                        <ul className="space-y-0.5">
                          {linked.map((e) => (
                            <li key={e.id} className="text-sm text-foreground">• {e.name}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}
                {activeTab === "experiences" && (() => {
                  const linked = profileContributions.filter((c) => (c.experienceIds || []).includes(viewingEntry.id));
                  return (
                    <div className="pt-1">
                      <p className="text-xs font-medium text-muted-foreground mb-1">Contribuciones vinculadas</p>
                      {linked.length === 0 ? (
                        <p className="text-xs text-muted-foreground/70">Ninguna</p>
                      ) : (
                        <ul className="space-y-0.5">
                          {linked.map((c) => (
                            <li key={c.id} className="text-sm text-foreground">• {c.name}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                Seleccioná una entrada
              </div>
            )}
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}

interface SkillWithSource extends Skill {
  sourceName: string;
  sourceSkills: Skill[];
}

interface SourceGroup {
  name: string;
  skills: SkillWithSource[];
  levelSubtitles: Record<string, string>;
  levelSubtitleDescriptions: Record<string, string>;
  unlockedLevel: number;
  // Cumbres alcanzadas: nivel -> nombre de la cumbre.
  reachedCumbres: Record<number, string>;
}

const reachedCumbresOf = (c: Area | Project): Record<number, string> =>
  Object.fromEntries(
    (c.milestoneLevels || [])
      .filter(l => isCumbreReached(c, l))
      .map(l => [l, cumbreTitleOf(c, l)])
  );

// Entrada de la red de Achievements: un nodo completado o un learning/tool/thought asociado a él.
interface AchievementActivity {
  id: string;
  type: 'node' | 'learning' | 'tool' | 'thought';
  title: string;
  sentence: string;
  completedAt?: string | null;
  skill?: SkillWithSource;
  // Reflexión node: drawn with the note icon, shows its Planteo and opens every entry on click.
  isReflection?: boolean;
}

const formatAchievementDate = (dateString: string): string => {
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-AR', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
};

// Every entry written in a Reflexión node, each with its date/time and a divider -- shown in the
// Achievements detail panel when the node's name is picked. A note saved before entries
// existed lives in the description.
function ReflectionEntriesList({ skill }: { skill: Skill }) {
  const entries: { date: string; time?: string; text: string }[] = skill.reflectionEntries?.length
    ? skill.reflectionEntries
    : skill.description?.trim() ? [{ date: "", text: skill.description.trim() }] : [];
  if (entries.length === 0) return null;
  return (
    <div className="pt-2 border-t border-border">
      <p className="text-xs text-foreground uppercase tracking-wide mb-2 font-semibold">Registros</p>
      {entries.map((entry, i) => (
        <div key={i} className="pb-3 mb-3 border-b border-border/50 last:border-b-0 last:mb-0">
          {entry.date && (
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground dark:text-zinc-500 mb-0.5">
              {formatAchievementDate(entry.date + "T00:00:00")}
              {entry.time && ` · ${entry.time}`}
            </p>
          )}
          <p className="text-xs text-foreground/90 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">{entry.text}</p>
        </div>
      ))}
    </div>
  );
}

function AchievementsSection({ learnings = [], tools = [], thoughts = [] }: { learnings?: JournalLearning[]; tools?: JournalTool[]; thoughts?: JournalThought[] }) {
  const { areas, mainQuests, sideQuests } = useSkillTree();
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [selectedSubtasks, setSelectedSubtasks] = useState<Skill[]>([]);
  const [selectedSubtaskId, setSelectedSubtaskId] = useState<string | null>(null);
  const [selectedSourceSkills, setSelectedSourceSkills] = useState<Skill[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [expandedLevels, setExpandedLevels] = useState<Set<string>>(new Set());
  const [selectedLevel, setSelectedLevel] = useState<{ level: number; subtitle: string; description: string; groupName: string } | null>(null);
  const [selectedGroupName, setSelectedGroupName] = useState<string | null>(null);
  const [viewingThought, setViewingThought] = useState<JournalThought | null>(null);
  const [viewingLearning, setViewingLearning] = useState<JournalLearning | null>(null);
  const [viewingTool, setViewingTool] = useState<JournalTool | null>(null);
  const [viewingReflection, setViewingReflection] = useState<Skill | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Extract skill name from learning title
  // Format: "Skill Title (+XP en SkillName)"
  const extractSkillNameFromLearning = (title: string): { skillName: string; xp: number } | null => {
    const match = title.match(/\(\+(\d+)\s+XP\s+en\s+([^)]+)\)/);
    if (match) {
      return { xp: parseInt(match[1]), skillName: match[2] };
    }
    return null;
  };
  
  // Get learnings and tools for the selected skill
  const getRelatedEntries = (skillId: string) => {
    const relatedLearnings = learnings.filter(l => l.skillId === skillId);
    const relatedTools = tools.filter(t => t.skillId === skillId);
    
    return { learnings: relatedLearnings, tools: relatedTools };
  };

  // Get thoughts for the selected skill by skillId
  const getThoughtsForSkill = (skillId: string) => {
    return thoughts.filter(t => t.skillId === skillId);
  };

  // Activities for the path graph: the completed node (with its date) followed by its learnings, tools and thoughts
  const buildSkillActivities = (skill: SkillWithSource): AchievementActivity[] => {
    const activities: AchievementActivity[] = [];
    // The first node of each level is auto-confirmed (see SkillNode), so it isn't a real achievement
    if (skill.status === "mastered" && skill.levelPosition !== 1) {
      const isReflection = skill.isReflection === 1;
      activities.push({
        id: `node-${skill.id}`,
        type: 'node',
        title: skill.title,
        sentence: isReflection ? (skill.reflectionPrompt || "") : skill.description,
        completedAt: skill.completedAt,
        skill,
        isReflection,
      });
    }
    activities.push(
      ...learnings.filter(l => l.skillId === skill.id).map(l => ({ id: l.id, type: 'learning' as const, title: l.title, sentence: l.sentence })),
      ...tools.filter(t => t.skillId === skill.id).map(t => ({ id: t.id, type: 'tool' as const, title: t.title, sentence: t.sentence })),
      ...thoughts.filter(t => t.skillId === skill.id).map(t => ({ id: t.id, type: 'thought' as const, title: t.title, sentence: t.sentence })),
    );
    return activities;
  };

  const openActivity = (activity: AchievementActivity) => {
    if (activity.type === 'node') {
      if (activity.isReflection && activity.skill) setViewingReflection(activity.skill);
      else if (activity.skill) handleSelectSkill(activity.skill);
    } else if (activity.type === 'learning') {
      const learning = learnings.find(l => l.id === activity.id);
      if (learning) setViewingLearning(learning);
    } else if (activity.type === 'tool') {
      const tool = tools.find(t => t.id === activity.id);
      if (tool) setViewingTool(tool);
    } else if (activity.type === 'thought') {
      const thought = thoughts.find(t => t.id === activity.id);
      if (thought) setViewingThought(thought);
    }
  };

  // Group completed skills by source
  const sourceGroups: SourceGroup[] = [];
  
  // Sort function to order skills like in the skill tree
  const sortByPosition = (a: Skill, b: Skill) => {
    if (a.level !== b.level) return a.level - b.level;
    return a.y - b.y;
  };

  // From areas
  areas.forEach((area: Area) => {
    const allSkillsToShow = area.skills
      .filter((s: Skill) => {
        const titleLower = s.title.toLowerCase();
        const isPlaceholder = titleLower === "inicio" || titleLower.includes("next challenge") || titleLower.includes("next challange") || titleLower.includes("next objective quest") || titleLower.includes("objective quest");
        if (isPlaceholder) return false;
        
        // Only show mastered skills from the unlocked level
        if (s.level === area.unlockedLevel && s.status === "mastered") return true;
        // Show available (next) skill from unlocked level
        if (s.level === area.unlockedLevel && s.status === "available") return true;
        
        // For previous levels, only show mastered skills
        if (s.level < area.unlockedLevel && s.status === "mastered") return true;
        
        return false;
      })
      .sort(sortByPosition)
      .map((skill: Skill) => ({ ...skill, sourceName: area.name, sourceSkills: area.skills }));
    if (allSkillsToShow.length > 0) {
      sourceGroups.push({ name: area.name, skills: allSkillsToShow, levelSubtitles: area.levelSubtitles || {}, levelSubtitleDescriptions: area.levelSubtitleDescriptions || {}, unlockedLevel: area.unlockedLevel, reachedCumbres: reachedCumbresOf(area) });
    }
  });
  
  // From main quests
  mainQuests.forEach((project: Project) => {
    const allSkillsToShow = project.skills
      .filter((s: Skill) => {
        const titleLower = s.title.toLowerCase();
        const isPlaceholder = titleLower === "inicio" || titleLower.includes("next challenge") || titleLower.includes("next challange") || titleLower.includes("next objective quest") || titleLower.includes("objective quest");
        if (isPlaceholder) return false;
        
        // Only show mastered skills from the unlocked level
        if (s.level === project.unlockedLevel && s.status === "mastered") return true;
        // Show available (next) skill from unlocked level
        if (s.level === project.unlockedLevel && s.status === "available") return true;
        
        // For previous levels, only show mastered skills
        if (s.level < project.unlockedLevel && s.status === "mastered") return true;
        
        return false;
      })
      .sort(sortByPosition)
      .map((skill: Skill) => ({ ...skill, sourceName: project.name, sourceSkills: project.skills }));
    if (allSkillsToShow.length > 0) {
      sourceGroups.push({ name: project.name, skills: allSkillsToShow, levelSubtitles: project.levelSubtitles || {}, levelSubtitleDescriptions: project.levelSubtitleDescriptions || {}, unlockedLevel: project.unlockedLevel, reachedCumbres: reachedCumbresOf(project) });
    }
  });
  
  // From side quests
  sideQuests.forEach((project: Project) => {
    const allSkillsToShow = project.skills
      .filter((s: Skill) => {
        const titleLower = s.title.toLowerCase();
        const isPlaceholder = titleLower === "inicio" || titleLower.includes("next challenge") || titleLower.includes("next challange") || titleLower.includes("next objective quest") || titleLower.includes("objective quest");
        if (isPlaceholder) return false;
        
        // Only show mastered skills from the unlocked level
        if (s.level === project.unlockedLevel && s.status === "mastered") return true;
        // Show available (next) skill from unlocked level
        if (s.level === project.unlockedLevel && s.status === "available") return true;
        
        // For previous levels, only show mastered skills
        if (s.level < project.unlockedLevel && s.status === "mastered") return true;
        
        return false;
      })
      .sort(sortByPosition)
      .map((skill: Skill) => ({ ...skill, sourceName: project.name, sourceSkills: project.skills }));
    if (allSkillsToShow.length > 0) {
      sourceGroups.push({ name: project.name, skills: allSkillsToShow, levelSubtitles: project.levelSubtitles || {}, levelSubtitleDescriptions: project.levelSubtitleDescriptions || {}, unlockedLevel: project.unlockedLevel, reachedCumbres: reachedCumbresOf(project) });
    }
  });
  
  const allCompletedSkills = sourceGroups.flatMap(g => g.skills);
  const selectedSkill = allCompletedSkills.find(s => s.id === selectedSkillId);
  const selectedSubtask = selectedSubtasks.find(s => s.id === selectedSubtaskId);
  const hasSubtasks = selectedSubtasks.length > 0;

  const toggleGroup = (name: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const toggleLevel = (key: string) => {
    setExpandedLevels(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const findNextSkill = (currentSkill: Skill, allSkills: Skill[]): Skill | undefined => {
    const sameLevelSkills = allSkills
      .filter(s => s.level === currentSkill.level && s.y > currentSkill.y)
      .sort((a, b) => a.y - b.y);
    return sameLevelSkills[0];
  };

  const nextSkillForSelected = selectedSkill ? findNextSkill(selectedSkill, selectedSourceSkills) : undefined;
  const nextSubtaskForSelected = selectedSubtask ? findNextSkill(selectedSubtask, selectedSubtasks) : undefined;
  
  const handleSelectSkill = async (skill: SkillWithSource) => {
    setSelectedSkillId(skill.id);
    setSelectedSubtaskId(null);
    setSelectedLevel(null);
    setSelectedSourceSkills(skill.sourceSkills);
    try {
      const response = await fetch(`/api/skills/${skill.id}/subskills`);
      const allSubtasks = await response.json();
      const visibleLevels = calculateVisibleLevels(allSubtasks);
      const visibleSubtasks = allSubtasks
        .filter((s: Skill) => {
          const title = s.title.toLowerCase();
          const isPlaceholder = title === "inicio" || title.includes("next challenge") || title.includes("next challange") || title.includes("objective quest");
          return visibleLevels.has(s.level) && !isPlaceholder;
        })
        .sort(sortByPosition);
      setSelectedSubtasks(visibleSubtasks);
    } catch {
      setSelectedSubtasks([]);
    }
  };

  const handleThoughtLongPressStart = () => {
    longPressTimer.current = setTimeout(() => {
      // Long press triggered
    }, 500);
  };

  const handleThoughtLongPressEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleLearningClick = (learning: JournalLearning) => {
    longPressTimer.current = setTimeout(() => {
      setViewingLearning(learning);
    }, 500);
  };

  const handleLearningEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleToolClick = (tool: JournalTool) => {
    longPressTimer.current = setTimeout(() => {
      setViewingTool(tool);
    }, 500);
  };

  const handleToolEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <>
      {/* Thought Detail Dialog */}
      <Dialog open={!!viewingThought} onOpenChange={(open) => !open && setViewingThought(null)}>
        <DialogContent className="bg-zinc-900 border-zinc-700 max-w-lg">
          <DialogTitle className="text-zinc-100">
            {viewingThought?.title}
          </DialogTitle>
          <div className="space-y-3">
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">
              {viewingThought?.sentence}
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reflexión Detail Dialog: everything written in the node -- title, Planteo and every
          dated entry. A note saved before entries existed lives in the description. */}
      <Dialog open={!!viewingReflection} onOpenChange={(open) => !open && setViewingReflection(null)}>
        <DialogContent className="bg-zinc-900 border-zinc-700 max-w-lg max-h-[85vh] flex flex-col">
          <DialogTitle className="text-zinc-100 shrink-0">
            {viewingReflection?.title || "Reflexión"}
          </DialogTitle>
          <div className="flex-1 min-h-0 overflow-y-auto minimal-scrollbar pr-1 space-y-4">
            {viewingReflection?.reflectionPrompt?.trim() && (
              <p className="text-sm text-zinc-400 italic leading-relaxed whitespace-pre-wrap break-words">
                {viewingReflection.reflectionPrompt}
              </p>
            )}
            {(() => {
              const entries = viewingReflection?.reflectionEntries?.length
                ? viewingReflection.reflectionEntries
                : viewingReflection?.description?.trim() ? [{ date: "", text: viewingReflection.description.trim() }] : [];
              return entries.length > 0 && (
                <div className="border-t border-zinc-700">
                  {entries.map((entry, i) => (
                    <div key={i} className="py-3 border-b border-zinc-700">
                      {entry.date && (
                        <p className="text-[10px] uppercase tracking-wide text-zinc-500 mb-1">
                          {formatAchievementDate(entry.date + "T00:00:00")}
                          {entry.time && ` · ${entry.time}`}
                        </p>
                      )}
                      <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">{entry.text}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </DialogContent>
      </Dialog>

      {/* Learning Detail Dialog */}
      <Dialog open={!!viewingLearning} onOpenChange={(open) => !open && setViewingLearning(null)}>
        <DialogContent className="bg-zinc-900 border-zinc-700 max-w-lg">
          <DialogTitle className="text-zinc-100">
            {viewingLearning?.title}
          </DialogTitle>
          <div className="space-y-3">
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">
              {viewingLearning?.sentence}
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* Tool Detail Dialog */}
      <Dialog open={!!viewingTool} onOpenChange={(open) => !open && setViewingTool(null)}>
        <DialogContent className="bg-zinc-900 border-zinc-700 max-w-lg">
          <DialogTitle className="text-zinc-100">
            {viewingTool?.title}
          </DialogTitle>
          <div className="space-y-3">
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">
              {viewingTool?.sentence}
            </p>
          </div>
        </DialogContent>
      </Dialog>

      <div className="flex h-full overflow-hidden flex-col md:flex-row gap-8 md:gap-0">
        <div className={`${hasSubtasks ? 'md:w-1/3' : 'md:w-1/2'} w-full md:h-full max-h-[30vh] md:max-h-none overflow-hidden md:border-r border-border md:pr-4`}>
        <ScrollArea className="h-full">
          <div className="flex flex-col min-h-0">
            {sourceGroups.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Scroll className="h-8 w-8 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground text-sm">No completed tasks</p>
              </div>
            ) : (
              <div className="space-y-1">
              {sourceGroups.map((group) => (
                <div key={group.name}>
                  <button
                    onClick={() => {
                      toggleGroup(group.name);
                      setSelectedGroupName(group.name);
                      setSelectedSkillId(null);
                      setSelectedSubtaskId(null);
                      setSelectedLevel(null);
                    }}
                    className="w-full text-left px-3 py-2 rounded-md text-sm font-medium transition-colors hover:bg-muted/50 flex items-center justify-between"
                    data-testid={`group-${group.name}`}
                  >
                    <span>{group.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {expandedGroups.has(group.name) ? "▼" : "▶"} {group.skills.length}
                    </span>
                  </button>
                  {expandedGroups.has(group.name) && (
                    <div className="ml-3 border-l border-border pl-2 space-y-0.5 flex flex-col">
                      {(() => {
                        // Group skills by level
                        const skillsByLevel = new Map<number, SkillWithSource[]>();
                        group.skills.forEach(skill => {
                          const level = skill.level;
                          if (!skillsByLevel.has(level)) {
                            skillsByLevel.set(level, []);
                          }
                          skillsByLevel.get(level)!.push(skill);
                        });
                        
                        // Sort levels and filter to show only levels up to and including the unlocked level
                        const allLevels = Array.from(skillsByLevel.keys()).sort((a, b) => a - b);
                        const sortedLevels = allLevels.filter(level => level <= group.unlockedLevel);
                        
                        return sortedLevels.map(level => {
                          const levelSkills = skillsByLevel.get(level)!;
                          const subtitle = group.levelSubtitles[level.toString()] || "";
                          const description = group.levelSubtitleDescriptions[level.toString()] || "";
                          const levelKey = `${group.name}-level-${level}`;
                          const levelLabel = subtitle ? `Nivel ${level}: ${subtitle}` : `Nivel ${level}`;
                          const isLevelSelected = selectedLevel?.groupName === group.name && selectedLevel?.level === level;
                          
                          return (
                            <div key={levelKey}>
                              <button
                                onClick={() => {
                                  toggleLevel(levelKey);
                                  setSelectedLevel({ level, subtitle, description, groupName: group.name });
                                  setSelectedSkillId(null);
                                  setSelectedSubtaskId(null);
                                  setSelectedSubtasks([]);
                                }}
                                className={`w-full text-left px-3 py-1.5 rounded-md text-xs font-medium transition-colors hover:bg-muted/50 flex items-center justify-between gap-2 ${expandedLevels.has(levelKey) ? "bg-muted/30 text-foreground" : "text-muted-foreground"}`}
                              >
                                <span className="min-w-0 break-words">
                                  {levelLabel}
                                  {group.reachedCumbres[level] && (
                                    <span className="mt-0.5 flex items-center gap-1 text-emerald-500" data-testid="journal-cumbre-reached">
                                      <Flag className="h-3 w-3 flex-shrink-0 fill-emerald-500" />
                                      <span className="break-words">Cumbre: {group.reachedCumbres[level]}</span>
                                    </span>
                                  )}
                                </span>
                                <span className="text-xs shrink-0">
                                  {expandedLevels.has(levelKey) ? "▼" : "▶"} {levelSkills.length}
                                </span>
                              </button>
                              {expandedLevels.has(levelKey) && (
                                <div className="ml-3 border-l border-border/50 pl-2 space-y-0.5 flex flex-col">
                                  {levelSkills.map((skill) => {
                                    const isCompleted = skill.status === "mastered";
                                    const isManuallyLocked = skill.manualLock === 1;
                                    return (
                                      <button
                                        key={skill.id}
                                        onClick={() => handleSelectSkill(skill)}
                                        className={`w-full text-left px-3 py-1.5 rounded-md text-sm transition-colors ${
                                          selectedSkillId === skill.id 
                                            ? "bg-muted text-foreground" 
                                            : isCompleted
                                              ? "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                                              : isManuallyLocked
                                                ? "text-muted-foreground/60 hover:bg-muted/50 hover:text-muted-foreground"
                                                : "text-yellow-600 dark:text-yellow-500 hover:bg-muted/50 hover:text-yellow-500"
                                        }`}
                                        data-testid={`diary-entry-${skill.id}`}
                                      >
                                        {!isCompleted && "○ "}{skill.title}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          </div>
        </ScrollArea>
      </div>
      
      {hasSubtasks && (
        <div className="w-full md:w-1/3 md:h-full max-h-[24vh] md:max-h-none overflow-hidden md:border-r border-border md:px-4 flex flex-col">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2 flex-shrink-0">Subtasks</p>
          <ScrollArea className="flex-1 min-h-0">
            <div className="space-y-1">
              {selectedSubtasks.map((subtask) => (
                <button
                  key={subtask.id}
                  onClick={() => setSelectedSubtaskId(subtask.id)}
                  className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                    selectedSubtaskId === subtask.id
                      ? "bg-muted text-foreground"
                      : subtask.status === "mastered"
                        ? "text-foreground hover:bg-muted/50"
                        : "text-muted-foreground/50 hover:bg-muted/30"
                  }`}
                >
                  {subtask.title}
                </button>
              ))}
            </div>
          </ScrollArea>
        </div>
      )}
      
      <div className={`${hasSubtasks ? 'md:w-1/3' : 'md:w-1/2'} w-full h-full pt-2 md:pt-0 md:pl-4 overflow-hidden flex-1 min-h-0`}>
        <div className="h-full overflow-y-auto overscroll-contain touch-pan-y pr-2 minimal-scrollbar">
          {selectedSubtask ? (
            <div className="space-y-4">
              <h3 className="font-medium text-foreground">
                {selectedSubtask.title}
              </h3>
              {selectedSubtask.description && (
                <p className="text-sm text-muted-foreground">
                  {selectedSubtask.description}
                </p>
              )}
              {selectedSubtask.feedback && (
                <div className="pt-2">
                  <p className="text-xs text-foreground uppercase tracking-wide mb-2">Feedback</p>
                  <p className="text-sm text-yellow-500 dark:text-yellow-400 leading-relaxed">
                    {selectedSubtask.feedback}
                  </p>
                </div>
              )}
            </div>
          ) : selectedSkill ? (
            <div className="space-y-4">
              <h3 className="font-medium text-foreground">
                {selectedSkill.title}
              </h3>
              <p className="text-xs text-muted-foreground/60">{selectedSkill.sourceName}</p>
              {selectedSkill.isReflection === 1 ? (
                <>
                  {selectedSkill.reflectionPrompt?.trim() && (
                    <p className="text-sm text-muted-foreground italic whitespace-pre-wrap break-words">
                      {selectedSkill.reflectionPrompt}
                    </p>
                  )}
                  <ReflectionEntriesList skill={selectedSkill} />
                </>
              ) : selectedSkill.description && (
                <p className="text-sm text-muted-foreground">
                  {selectedSkill.description}
                </p>
              )}

              {/* Thoughts Section */}
              {(() => {
                const skillThoughts = getThoughtsForSkill(selectedSkill.id);
                return skillThoughts.length > 0 ? (
                  <div className="pt-2 border-t border-border">
                    <p className="text-xs text-foreground uppercase tracking-wide mb-2 font-semibold flex items-center gap-1">
                      <BookOpen className="h-3 w-3 text-purple-400" /> Thoughts
                    </p>
                    <div className="space-y-2">
                      {skillThoughts.map((thought) => (
                        <div
                          key={thought.id}
                          className="bg-zinc-800/30 rounded p-2 border border-zinc-700/30 cursor-pointer hover:bg-zinc-800/50 transition-colors"
                          onMouseDown={() => handleThoughtLongPressStart()}
                          onMouseUp={() => {
                            handleThoughtLongPressEnd();
                            setViewingThought(thought);
                          }}
                          onMouseLeave={() => handleThoughtLongPressEnd()}
                          onTouchStart={() => handleThoughtLongPressStart()}
                          onTouchEnd={() => {
                            handleThoughtLongPressEnd();
                            setViewingThought(thought);
                          }}
                        >
                          <p className="text-xs font-medium text-zinc-100">{thought.title}</p>
                          <p className="text-xs text-zinc-400 line-clamp-2">{thought.sentence}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null;
              })()}
              
              {/* XP and Skill Section */}
              {selectedSkill && "experiencePoints" in selectedSkill && (selectedSkill as any).experiencePoints > 0 && (
                <div className="pt-2 border-t border-border">
                  <p className="text-xs text-foreground uppercase tracking-wide mb-2 font-semibold">Experience</p>
                  <p className="text-sm font-medium text-blue-400">+{(selectedSkill as any).experiencePoints} XP</p>
                </div>
              )}
              
              {/* Learnings Section */}
              {(() => {
                const { learnings: relatedLearnings } = getRelatedEntries(selectedSkill.id);
                return relatedLearnings.length > 0 ? (
                  <div className="pt-2 border-t border-border">
                    <p className="text-xs text-foreground uppercase tracking-wide mb-2 font-semibold flex items-center gap-1">
                      <Lightbulb className="h-3 w-3 text-yellow-500" /> Learnings
                    </p>
                    <div className="space-y-2">
                      {relatedLearnings.map((learning) => (
                        <div
                          key={learning.id}
                          className="bg-zinc-800/30 rounded p-2 border border-zinc-700/30 cursor-pointer hover:bg-zinc-800/50 transition-colors"
                          onMouseDown={() => handleLearningClick(learning)}
                          onMouseUp={handleLearningEnd}
                          onMouseLeave={handleLearningEnd}
                          onTouchStart={() => handleLearningClick(learning)}
                          onTouchEnd={handleLearningEnd}
                        >
                          <p className="text-xs text-zinc-300 line-clamp-2">{learning.sentence}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null;
              })()}
              
              {/* Tools Section */}
              {(() => {
                const { tools: relatedTools } = getRelatedEntries(selectedSkill.id);
                return relatedTools.length > 0 ? (
                  <div className="pt-2 border-t border-border">
                    <p className="text-xs text-foreground uppercase tracking-wide mb-2 font-semibold flex items-center gap-1">
                      <Wrench className="h-3 w-3 text-blue-400" /> Tools
                    </p>
                    <div className="space-y-2">
                      {relatedTools.map((tool) => (
                        <div
                          key={tool.id}
                          className="bg-zinc-800/30 rounded p-2 border border-zinc-700/30 cursor-pointer hover:bg-zinc-800/50 transition-colors"
                          onMouseDown={() => handleToolClick(tool)}
                          onMouseUp={handleToolEnd}
                          onMouseLeave={handleToolEnd}
                          onTouchStart={() => handleToolClick(tool)}
                          onTouchEnd={handleToolEnd}
                        >
                          <p className="text-xs font-medium text-zinc-100">{tool.title}</p>
                          <p className="text-xs text-zinc-400 line-clamp-2">{tool.sentence}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null;
              })()}
              
              {(selectedSkill.feedback || selectedSubtasks.some(s => s.feedback)) && (
                <div className="pt-2">
                  <p className="text-xs text-foreground uppercase tracking-wide mb-2">Feedback</p>
                  {selectedSkill.feedback && (
                    <p className="text-sm text-yellow-500 dark:text-yellow-400 leading-relaxed">
                      {selectedSkill.feedback}
                    </p>
                  )}
                  {selectedSubtasks.filter(s => s.feedback).length > 0 && (
                    <div className={selectedSkill.feedback ? "mt-4 space-y-3" : "space-y-3"}>
                      {selectedSubtasks.filter(s => s.feedback).map((subtask) => (
                        <div key={subtask.id} className="border-t border-dotted border-muted-foreground/30 pt-3">
                          <p className="text-xs text-muted-foreground mb-1">{subtask.title}</p>
                          <p className="text-sm text-yellow-500 dark:text-yellow-400 leading-relaxed">
                            {subtask.feedback}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : selectedLevel ? (
            <div className="h-full flex flex-col">
              {/* Chain of Thinking Path Graph */}
              {(() => {
                // Get all skills for this level in this group
                const group = sourceGroups.find(g => g.name === selectedLevel.groupName);
                if (!group) return null;
                
                const levelSkills = group.skills.filter(s => s.level === selectedLevel.level);
                
                // Collect all activities (learnings, tools, thoughts) for this level in order
                const levelActivities = levelSkills.flatMap(buildSkillActivities);
                
                return (
                  <>
                    {levelActivities.length > 0 ? (
                      <div className="space-y-4">
                        <h3 className="font-medium text-foreground mb-4">
                          {selectedLevel.subtitle ? `Nivel ${selectedLevel.level}: ${selectedLevel.subtitle}` : `Nivel ${selectedLevel.level}`}
                        </h3>
                        <p className="text-xs text-muted-foreground/60 mb-6">{selectedLevel.groupName}</p>
                        
                        <div className="pt-6">
                          <div className="relative">
                            {/* Vertical line connecting all nodes */}
                            <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-muted-foreground/30 to-muted-foreground/50 dark:from-zinc-600 dark:to-zinc-700" style={{height: `calc(100% - 1.5rem)`}} />
                            
                            <div className="space-y-6">
                              {levelActivities.map((activity, index) => (
                                <div key={activity.id} className="flex gap-6 relative">
                                  {/* Node */}
                                  <div className="flex-shrink-0 flex justify-center">
                                    <button
                                      onClick={() => openActivity(activity)}
                                      className={activity.type === 'node'
                                        ? "w-12 h-12 rounded-full bg-foreground border-2 border-foreground text-background shadow-sm flex items-center justify-center flex-shrink-0 transition-all hover:shadow-lg hover:shadow-foreground/10 group relative z-10"
                                        : "w-12 h-12 rounded-full bg-background border-2 border-border flex items-center justify-center flex-shrink-0 hover:border-muted-foreground/50 transition-all hover:shadow-lg hover:shadow-foreground/10 dark:bg-zinc-900 dark:border-zinc-700 dark:hover:border-zinc-500 dark:hover:shadow-zinc-900/50 group relative z-10"}
                                    >
                                      {activity.type === 'node' ? (
                                        activity.isReflection ? <NotebookPen size={18} /> : <Check size={18} strokeWidth={3} />
                                      ) : activity.type === 'learning' ? (
                                        <Lightbulb className="h-5 w-5 text-yellow-500 group-hover:text-yellow-400" />
                                      ) : activity.type === 'tool' ? (
                                        <Wrench className="h-5 w-5 text-blue-500 group-hover:text-blue-400" />
                                      ) : (
                                        <BookOpen className="h-5 w-5 text-purple-500 group-hover:text-purple-400" />
                                      )}
                                    </button>
                                  </div>
                                  
                                  {/* Content */}
                                  <div className="flex-1 pt-1">
                                    <div className="bg-transparent border border-border/30 rounded-lg p-4 hover:bg-muted/30 transition-colors cursor-pointer group dark:bg-zinc-800/40 dark:border-zinc-700/50 dark:hover:bg-zinc-800/60"
                                      onClick={() => openActivity(activity)}
                                    >
                                      <p className="text-sm font-medium text-foreground mb-2 group-hover:text-foreground transition-colors dark:text-zinc-200 dark:group-hover:text-zinc-50">
                                        {activity.title}
                                      </p>
                                      {activity.type === 'node' && activity.completedAt && (
                                        <p className="text-xs text-green-600 dark:text-green-500 mb-2">
                                          ✓ Completado el {formatAchievementDate(activity.completedAt)}
                                        </p>
                                      )}
                                      <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap group-hover:text-muted-foreground/80 transition-colors dark:text-zinc-400 dark:group-hover:text-zinc-300">
                                        {activity.sentence}
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center">
                        <h3 className="font-medium text-foreground mb-2">
                          {selectedLevel.subtitle ? `Nivel ${selectedLevel.level}: ${selectedLevel.subtitle}` : `Nivel ${selectedLevel.level}`}
                        </h3>
                        <p className="text-xs text-muted-foreground/60">
                          {selectedLevel.groupName}
                        </p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          ) : selectedGroupName ? (
            <div className="space-y-4">
              <h3 className="font-medium text-foreground">
                {selectedGroupName}
              </h3>
              
              {/* Chain of Thinking Path Graph for Full Group */}
              {(() => {
                const group = sourceGroups.find(g => g.name === selectedGroupName);
                if (!group) return null;
                
                // Group activities by level
                const activitiesByLevel: Record<number, AchievementActivity[]> = {};
                
                group.skills.forEach(skill => {
                  const skillActivities = buildSkillActivities(skill);
                  if (skillActivities.length === 0) return;
                  if (!activitiesByLevel[skill.level]) {
                    activitiesByLevel[skill.level] = [];
                  }
                  activitiesByLevel[skill.level].push(...skillActivities);
                });
                
                const sortedLevels = Object.keys(activitiesByLevel)
                  .map(Number)
                  .sort((a, b) => a - b);
                
                return sortedLevels.length > 0 ? (
                  <div className="pt-6 space-y-8">
                    {sortedLevels.map((level, levelIndex) => {
                      const levelActivities = activitiesByLevel[level];
                      const hasRealSubtitle = group.levelSubtitles[level];
                      
                      return (
                        <div key={`level-${level}`}>
                          {/* Level Separator */}
                          <div className="text-center mb-6">
                            <div className="flex items-center gap-4 mb-2">
                              <div className="flex-1 h-px bg-gradient-to-r from-muted-foreground/30 to-transparent dark:from-zinc-600/50 dark:to-transparent" />
                              <span className="text-sm font-semibold text-muted-foreground dark:text-zinc-400 whitespace-nowrap">
                                LEVEL {level}
                              </span>
                              <div className="flex-1 h-px bg-gradient-to-l from-muted-foreground/30 to-transparent dark:from-zinc-600/50 dark:to-transparent" />
                            </div>
                            {hasRealSubtitle && (
                              <p className="text-sm text-muted-foreground/70 dark:text-zinc-500">
                                {hasRealSubtitle}
                              </p>
                            )}
                            {group.reachedCumbres[level] && (
                              <p className="mt-1 flex items-center justify-center gap-1.5 text-sm font-semibold text-emerald-500">
                                <Flag className="h-3.5 w-3.5 fill-emerald-500" />
                                Cumbre alcanzada: {group.reachedCumbres[level]}
                              </p>
                            )}
                          </div>
                          
                          {/* Activities for this level */}
                          <div className="relative">
                            {/* Vertical line for this level */}
                            <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-muted-foreground/30 to-muted-foreground/50 dark:from-zinc-600 dark:to-zinc-700" style={{height: `calc(100% - 1.5rem)`}} />
                            
                            <div className="space-y-6">
                              {levelActivities.map((activity, index) => (
                                <div key={activity.id} className="flex gap-6 relative">
                                  {/* Node */}
                                  <div className="flex-shrink-0 flex justify-center">
                                    <button
                                      onClick={() => openActivity(activity)}
                                      className={activity.type === 'node'
                                        ? "w-12 h-12 rounded-full bg-foreground border-2 border-foreground text-background shadow-sm flex items-center justify-center flex-shrink-0 transition-all hover:shadow-lg hover:shadow-foreground/10 group relative z-10"
                                        : "w-12 h-12 rounded-full bg-background border-2 border-border flex items-center justify-center flex-shrink-0 hover:border-muted-foreground/50 transition-all hover:shadow-lg hover:shadow-foreground/10 dark:bg-zinc-900 dark:border-zinc-700 dark:hover:border-zinc-500 dark:hover:shadow-zinc-900/50 group relative z-10"}
                                    >
                                      {activity.type === 'node' ? (
                                        activity.isReflection ? <NotebookPen size={18} /> : <Check size={18} strokeWidth={3} />
                                      ) : activity.type === 'learning' ? (
                                        <Lightbulb className="h-5 w-5 text-yellow-500 group-hover:text-yellow-400" />
                                      ) : activity.type === 'tool' ? (
                                        <Wrench className="h-5 w-5 text-blue-500 group-hover:text-blue-400" />
                                      ) : (
                                        <BookOpen className="h-5 w-5 text-purple-500 group-hover:text-purple-400" />
                                      )}
                                    </button>
                                  </div>
                                  
                                  {/* Content */}
                                  <div className="flex-1 pt-1">
                                    <div className="bg-transparent border border-border/30 rounded-lg p-4 hover:bg-muted/30 transition-colors cursor-pointer group dark:bg-zinc-800/40 dark:border-zinc-700/50 dark:hover:bg-zinc-800/60"
                                      onClick={() => openActivity(activity)}
                                    >
                                      <p className="text-sm font-medium text-foreground mb-2 group-hover:text-foreground transition-colors dark:text-zinc-200 dark:group-hover:text-zinc-50">
                                        {activity.title}
                                      </p>
                                      {activity.type === 'node' && activity.completedAt && (
                                        <p className="text-xs text-green-600 dark:text-green-500 mb-2">
                                          ✓ Completado el {formatAchievementDate(activity.completedAt)}
                                        </p>
                                      )}
                                      <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap group-hover:text-muted-foreground/80 transition-colors dark:text-zinc-400 dark:group-hover:text-zinc-300">
                                        {activity.sentence}
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground/50 italic">
                    Sin actividades registradas
                  </p>
                );
              })()}
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-muted-foreground/40 text-sm">
              Select a task
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
}

const SKILLS_LIST = ["Limpieza", "Guitarra", "Lectura", "Growth mindset", "Comunicación"];
const xpPerLevel = 500;

interface LegacySkill {
  name: string;
  currentXp: number;
  level: number;
  goalXp?: number;
  completed?: boolean;
  completedAt?: string | null;
}

function SkillsSection({ journalLearnings, journalTools, journalThoughts }: { journalLearnings: JournalLearning[]; journalTools: JournalTool[]; journalThoughts: JournalThought[] }) {
  const queryClient = useQueryClient();
  const { globalSkills, globalSkillsLoading, refetchGlobalSkills, deleteGlobalSkill, createGlobalSkill, areas, mainQuests, sideQuests, emergentQuests, experienceQuests } = useSkillTree();
  
  // Legacy skills from localStorage (the original hardcoded ones)
  const [legacySkills, setLegacySkills] = useState<Record<string, LegacySkill>>({});
  
  // State for legacy skill area/quest association dialog
  const [legacySkillDialogOpen, setLegacySkillDialogOpen] = useState(false);
  const [selectedLegacySkill, setSelectedLegacySkill] = useState<string | null>(null);
  const [selectedSourceType, setSelectedSourceType] = useState<"area" | "project" | null>(null);
  const [selectedAreaIds, setSelectedAreaIds] = useState<string[]>([]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [isEditingGlobalSkill, setIsEditingGlobalSkill] = useState(false);
  const [legacySkillAssociations, setLegacySkillAssociations] = useState<Record<string, Array<{ type: "area" | "project"; id: string }>>>({});
  const [pressingSkill, setPressingSkill] = useState<string | null>(null);
  const [legacySkillMenuOpen, setLegacySkillMenuOpen] = useState<string | null>(null);
  const [legacySkillMenuPosition, setLegacySkillMenuPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const legacyLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const legacyIsLongPress = useRef(false);
  const legacyMenuOpenTime = useRef<number>(0);
  
  // Global skill menu state
  const [globalSkillMenuOpen, setGlobalSkillMenuOpen] = useState<string | null>(null);
  const [globalSkillMenuPosition, setGlobalSkillMenuPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const globalLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const globalIsLongPress = useRef(false);
  const globalMenuOpenTime = useRef<number>(0);
  const [pressingGlobalSkill, setPressingGlobalSkill] = useState<string | null>(null);
  const [longTermModalOpen, setLongTermModalOpen] = useState(false);
  
  // State for creating new global skill
  const [isCreateSkillDialogOpen, setIsCreateSkillDialogOpen] = useState(false);
  const [skillCreationMode, setSkillCreationMode] = useState<'mode-selection' | 'subskill' | 'skill' | null>(null);
  const [parentSkillForSubskill, setParentSkillForSubskill] = useState<string>("");
  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillAreaId, setNewSkillAreaId] = useState<string>("");
  const [newSkillProjectId, setNewSkillProjectId] = useState<string>("");
  const createSkillLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // State for subskill long-press menu
  const [pressingSubskill, setPressingSubskill] = useState<string | null>(null);
  const [subskillMenuOpen, setSubskillMenuOpen] = useState<string | null>(null);
  const [subskillMenuPosition, setSubskillMenuPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const subskillLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subskillIsLongPress = useRef(false);
  const subskillMenuOpenTime = useRef<number>(0);
  
  // State for Meta modal
  const [metaModalOpen, setMetaModalOpen] = useState(false);
  const [selectedSkillForMeta, setSelectedSkillForMeta] = useState<{ id: string; name: string } | null>(null);
  const [goalXpValue, setGoalXpValue] = useState<string>("");
  
  // Clean up corrupted localStorage data with "0" prefixes on mount ONCE
  useEffect(() => {
    const raw = localStorage.getItem('skillsProgress');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const cleaned: Record<string, any> = {};
      for (const key of Object.keys(parsed)) {
        const cleanKey = key.replace(/^0+/, '');
        const skill = parsed[key];
        cleaned[cleanKey] = {
          ...skill,
          name: skill.name?.replace(/^0+/, '') ?? cleanKey
        };
      }
      localStorage.setItem('skillsProgress', JSON.stringify(cleaned));
      console.log('[CleanupEffect] Cleaned corrupted localStorage data');
    } catch (e) {
      console.error('[CleanupEffect] Error cleaning localStorage:', e);
    }
  }, []);

  // Monitor legacySkillMenuOpen state changes
  useEffect(() => {
    console.log('[STATE CHANGE] legacySkillMenuOpen updated to:', legacySkillMenuOpen);
  }, [legacySkillMenuOpen]);

  // Monitor globalSkillMenuOpen state changes
  useEffect(() => {
    console.log('[STATE CHANGE] globalSkillMenuOpen updated to:', globalSkillMenuOpen);
  }, [globalSkillMenuOpen]);

  // Load legacy skill associations from localStorage
  useEffect(() => {
    const stored = localStorage.getItem("legacySkillAssociations");
    console.log('[SkillsSection] Loading legacySkillAssociations from localStorage:', stored);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        // Migration: convert old single association to array
        // Also clean up "0" prefix from skill names
        const migrated: Record<string, Array<{ type: "area" | "project"; id: string }>> = {};
        let hasCleanupNeeded = false;
        
        Object.entries(parsed).forEach(([skill, assoc]) => {
            // Clean up "0" prefix in skill name
            const cleanedSkillName = (typeof skill === 'string' && skill.startsWith('0') && skill !== '0') 
              ? skill.substring(1) 
              : skill;
            if (cleanedSkillName !== skill) {
              hasCleanupNeeded = true;
              console.log('[SkillsSection] Cleaned association skill name:', skill, '→', cleanedSkillName);
            }
            
            if (Array.isArray(assoc)) {
              migrated[cleanedSkillName] = assoc.filter(a =>
                a &&
                typeof a === 'object' &&
                (a.type === 'area' || a.type === 'project') &&
                typeof a.id === 'string'
              );
            } else if (
              assoc &&
              typeof assoc === 'object' &&
              ('type' in assoc) && ('id' in assoc) &&
              ((assoc as any).type === 'area' || (assoc as any).type === 'project') &&
              typeof (assoc as any).id === 'string'
            ) {
              migrated[cleanedSkillName] = [{
                type: (assoc as any).type,
                id: (assoc as any).id
              }];
            } // else skip invalid
        });
        
        if (hasCleanupNeeded) {
          console.log('[SkillsSection] Saved cleaned legacySkillAssociations to localStorage');
          localStorage.setItem("legacySkillAssociations", JSON.stringify(migrated));
        }
        
        setLegacySkillAssociations(migrated);
      } catch (e) {
        console.error("Error parsing legacy skill associations:", e);
      }
    }
  }, []);
  
  // All quests combined
  const allProjects = [...mainQuests, ...sideQuests, ...emergentQuests, ...experienceQuests];

  const getContainerVisibleLevelCap = (container: {
    unlockedLevel?: number;
    endOfAreaLevel?: number;
    skills?: Skill[];
  }): number | null => {
    const candidates: number[] = [];

    if (container.unlockedLevel && container.unlockedLevel > 0) {
      candidates.push(container.unlockedLevel);
    }

    if (container.endOfAreaLevel && container.endOfAreaLevel > 0) {
      candidates.push(container.endOfAreaLevel);
    }

    const statusDerivedCap = (container.skills || [])
      .filter((s: Skill) => s.status === "available" || s.status === "mastered")
      .reduce((max: number, s: Skill) => Math.max(max, s.level || 1), 0);

    if (statusDerivedCap > 0) {
      candidates.push(statusDerivedCap);
    }

    if (candidates.length === 0) {
      return null;
    }

    return Math.max(1, Math.min(...candidates));
  };

  const getVisibleSkillLevel = (skill: GlobalSkill): number => {
    const rawLevel = Math.max(1, skill.level || 1);
    let cursor: GlobalSkill | undefined = skill;
    const visited = new Set<string>();

    while (cursor) {
      const areaId = cursor.areaId;
      if (areaId) {
        const area = areas.find((a: Area) => a.id === areaId);
        const cap = area ? getContainerVisibleLevelCap(area) : null;
        if (cap && cap > 0) {
          return Math.min(rawLevel, Math.max(1, cap));
        }
        break;
      }

      const projectId = cursor.projectId;
      if (projectId) {
        const project = allProjects.find((p: Project) => p.id === projectId);
        const cap = project ? getContainerVisibleLevelCap(project) : null;
        if (cap && cap > 0) {
          return Math.min(rawLevel, Math.max(1, cap));
        }
        break;
      }

      const parentSkillId: string | null | undefined = cursor.parentSkillId;
      if (!parentSkillId || visited.has(parentSkillId)) {
        break;
      }

      visited.add(parentSkillId);
      cursor = globalSkills.find((s: GlobalSkill) => s.id === parentSkillId);
    }

    return rawLevel;
  };
  
  // Handlers for legacy skill long-press
  const handleLegacySkillPointerDown = (e: React.PointerEvent, skillName: string) => {
    console.log('[LegacySkill] PointerDown:', skillName, e.pointerType);
    // Stop propagation to prevent closing menu
    e.stopPropagation();
    
    setPressingSkill(skillName);
    legacyIsLongPress.current = false;
    
    // Close menu if clicking on different skill
    if (legacySkillMenuOpen && legacySkillMenuOpen !== skillName) {
      setLegacySkillMenuOpen(null);
    }
    
    // Clear any existing timer
    if (legacyLongPressTimer.current) {
      clearTimeout(legacyLongPressTimer.current);
    }
    
    legacyLongPressTimer.current = setTimeout(() => {
      console.log('[LegacySkill] Long press TRIGGERED:', skillName);
      legacyIsLongPress.current = true;
      setPressingSkill(null);
      legacyMenuOpenTime.current = Date.now();
      setLegacySkillMenuPosition({ x: e.clientX, y: e.clientY });
      setLegacySkillMenuOpen(skillName);
    }, 400);
  };
  
  const handleLegacySkillPointerUp = (e: React.PointerEvent) => {
    console.log('[LegacySkill] PointerUp', { wasLongPress: legacyIsLongPress.current });
    // Stop propagation to prevent closing menu if menu is open
    if (legacySkillMenuOpen || legacyIsLongPress.current) {
      e.stopPropagation();
      e.preventDefault();
    }
    
    if (legacyIsLongPress.current) {
      // Menu handling already done in long press timeout
    } else {
      setPressingSkill(null);
      // Don't close menu - it should only close when user clicks outside or on a menu option
      // Keep menu open if it was recently opened
    }
    legacyIsLongPress.current = false;
    if (legacyLongPressTimer.current) {
      clearTimeout(legacyLongPressTimer.current);
      legacyLongPressTimer.current = null;
    }
  };
  
  const handleLegacySkillPointerCancel = (e: React.PointerEvent) => {
    console.log('[LegacySkill] PointerCancel');
    if (legacyIsLongPress.current) {
      e.stopPropagation();
      e.preventDefault();
      // Don't close menu if long press happened - menu should stay open
    } else {
      setPressingSkill(null);
      // Only close menu if enough time has passed since opening
      const timeSinceOpen = Date.now() - legacyMenuOpenTime.current;
      if (timeSinceOpen > 100) {
        // Safe to close menu if it's been open for >100ms without long press
        // setLegacySkillMenuOpen(null);
      }
    }
    legacyIsLongPress.current = false;
    if (legacyLongPressTimer.current) {
      clearTimeout(legacyLongPressTimer.current);
      legacyLongPressTimer.current = null;
    }
  };
  
  // Global skill long-press handlers
  const handleGlobalSkillPointerDown = (e: React.PointerEvent, skillId: string) => {
    console.log('[GlobalSkill] PointerDown:', skillId, e.pointerType);
    // Stop propagation to prevent closing menu
    e.stopPropagation();
    
    setPressingGlobalSkill(skillId);
    globalIsLongPress.current = false;
    
    // Close menu if clicking on different skill
    if (globalSkillMenuOpen && globalSkillMenuOpen !== skillId) {
      setGlobalSkillMenuOpen(null);
    }
    
    // Clear any existing timer
    if (globalLongPressTimer.current) {
      clearTimeout(globalLongPressTimer.current);
    }
    
    globalLongPressTimer.current = setTimeout(() => {
      console.log('[GlobalSkill] Long press TRIGGERED:', skillId);
      globalIsLongPress.current = true;
      setPressingGlobalSkill(null);
      globalMenuOpenTime.current = Date.now();
      setGlobalSkillMenuPosition({ x: e.clientX, y: e.clientY });
      setGlobalSkillMenuOpen(skillId);
    }, 400);
  };
  
  const handleGlobalSkillPointerUp = (e: React.PointerEvent) => {
    console.log('[GlobalSkill] PointerUp', { wasLongPress: globalIsLongPress.current });
    // Stop propagation to prevent closing menu if menu is open
    if (globalSkillMenuOpen || globalIsLongPress.current) {
      e.stopPropagation();
      e.preventDefault();
    }
    
    if (globalIsLongPress.current) {
      // Menu handling already done in long press timeout
    } else {
      setPressingGlobalSkill(null);
      // Don't close menu - it should only close when user clicks outside or on a menu option
      // Keep menu open if it was recently opened
    }
    globalIsLongPress.current = false;
    if (globalLongPressTimer.current) {
      clearTimeout(globalLongPressTimer.current);
      globalLongPressTimer.current = null;
    }
  };
  
  const handleGlobalSkillPointerCancel = (e: React.PointerEvent) => {
    console.log('[GlobalSkill] PointerCancel');
    if (globalIsLongPress.current) {
      e.stopPropagation();
      e.preventDefault();
      // Don't close menu if long press happened - menu should stay open
    } else {
      setPressingGlobalSkill(null);
      // Only close menu if enough time has passed since opening
      const timeSinceOpen = Date.now() - globalMenuOpenTime.current;
      if (timeSinceOpen > 100) {
        // Safe to close menu if it's been open for >100ms without long press
        // setGlobalSkillMenuOpen(null);
      }
    }
    globalIsLongPress.current = false;
    if (globalLongPressTimer.current) {
      clearTimeout(globalLongPressTimer.current);
      globalLongPressTimer.current = null;
    }
  };
  
  // Subskill long-press handlers
  const handleSubSkillPointerDown = (e: React.PointerEvent, subskillId: string) => {
    console.log('[SubSkill] PointerDown:', subskillId, e.pointerType);
    e.stopPropagation();
    
    setPressingSubskill(subskillId);
    subskillIsLongPress.current = false;
    
    // Close menu if clicking on different subskill
    if (subskillMenuOpen && subskillMenuOpen !== subskillId) {
      setSubskillMenuOpen(null);
    }
    
    // Clear any existing timer
    if (subskillLongPressTimer.current) {
      clearTimeout(subskillLongPressTimer.current);
    }
    
    subskillLongPressTimer.current = setTimeout(() => {
      console.log('[SubSkill] Long press TRIGGERED:', subskillId);
      subskillIsLongPress.current = true;
      setPressingSubskill(null);
      subskillMenuOpenTime.current = Date.now();
      setSubskillMenuPosition({ x: e.clientX, y: e.clientY });
      setSubskillMenuOpen(subskillId);
    }, 400);
  };
  
  const handleSubSkillPointerUp = (e: React.PointerEvent) => {
    console.log('[SubSkill] PointerUp', { wasLongPress: subskillIsLongPress.current });
    if (subskillMenuOpen || subskillIsLongPress.current) {
      e.stopPropagation();
      e.preventDefault();
    }
    
    if (subskillIsLongPress.current) {
      // Menu handling already done in long press timeout
    } else {
      setPressingSubskill(null);
    }
    subskillIsLongPress.current = false;
    if (subskillLongPressTimer.current) {
      clearTimeout(subskillLongPressTimer.current);
      subskillLongPressTimer.current = null;
    }
  };
  
  const handleSubSkillPointerCancel = (e: React.PointerEvent) => {
    console.log('[SubSkill] PointerCancel');
    if (subskillIsLongPress.current) {
      e.stopPropagation();
      e.preventDefault();
    } else {
      setPressingSubskill(null);
    }
    subskillIsLongPress.current = false;
    if (subskillLongPressTimer.current) {
      clearTimeout(subskillLongPressTimer.current);
      subskillLongPressTimer.current = null;
    }
  };
  
  const handleSaveGlobalSkillArea = async () => {
    if (selectedLegacySkill && (selectedAreaIds.length > 0 || selectedProjectIds.length > 0)) {
      try {
        const skillName = selectedLegacySkill;
        const newAreaId = selectedAreaIds.length > 0 ? selectedAreaIds[0] : undefined;
        const newProjectId = selectedProjectIds.length > 0 ? selectedProjectIds[0] : undefined;
        
        // Check if skill already exists in the new area/project
        const skillAlreadyExists = globalSkills.some(s => {
          const sameArea = s.areaId === newAreaId && newAreaId !== undefined;
          const sameProject = s.projectId === newProjectId && newProjectId !== undefined;
          const sameName = s.name === skillName && !s.parentSkillId;
          return sameName && (sameArea || sameProject);
        });
        
        if (skillAlreadyExists) {
          console.log('[SkillsSection] Skill already exists in the new area/project:', { skillName, newAreaId, newProjectId });
          alert(`Skill "${skillName}" already exists in this area/quest`);
          return;
        }
        
        // Create a copy of the skill in the new area/project
        console.log('[SkillsSection] Creating copy of skill in new area/project:', { skillName, newAreaId, newProjectId });
        await createGlobalSkill(skillName, newAreaId, newProjectId);
        
        refetchGlobalSkills();
        setLegacySkillDialogOpen(false);
        setSelectedLegacySkill(null);
        setSelectedAreaIds([]);
        setSelectedProjectIds([]);
        setIsEditingGlobalSkill(false);
      } catch (error) {
        console.error('[SkillsSection] Error saving global skill area:', error);
      }
    }
  };
  
  const handleSaveAssociation = async () => {
    if (selectedLegacySkill) {
      // Get old associations before update
      const oldAssociations = legacySkillAssociations[selectedLegacySkill] || [];
      const oldAreaIds = new Set(oldAssociations.filter(a => a.type === "area").map(a => a.id));
      const oldProjectIds = new Set(oldAssociations.filter(a => a.type === "project").map(a => a.id));
      const newAreaIds = new Set(selectedAreaIds);
      const newProjectIds = new Set(selectedProjectIds);
      
      // Detect new areas and projects being added
      const newAreasAdded = selectedAreaIds.filter(id => !oldAreaIds.has(id));
      const newProjectsAdded = selectedProjectIds.filter(id => !oldProjectIds.has(id));
      
      // If new areas are being added, replicate global skills from old areas to new areas
      if (newAreasAdded.length > 0 && oldAreaIds.size > 0) {
        console.log('[SkillsSection] Replicating global skills to new areas:', newAreasAdded);
        
        // Get global skills from all old areas (including subskills)
        const oldAreaGlobalSkills = globalSkills.filter((s: GlobalSkill) => {
          const isFromOldArea = s.areaId && oldAreaIds.has(s.areaId);
          return isFromOldArea;
        });
        
        // For each new area, create copies of the global skills
        for (const newAreaId of newAreasAdded) {
          // Create parent skills first
          const parentSkillsToCreate = oldAreaGlobalSkills.filter((s: GlobalSkill) => !s.parentSkillId);
          const parentSkillMap = new Map<string, string>(); // Maps old skill ID to new skill ID
          
          for (const skill of parentSkillsToCreate) {
            try {
              // Check if skill already exists in the new area
              const skillAlreadyExists = globalSkills.some(s => {
                return s.name === skill.name && s.areaId === newAreaId && !s.parentSkillId;
              });
              
              if (!skillAlreadyExists) {
                console.log(`[SkillsSection] Creating copy of skill "${skill.name}" in new area ${newAreaId}`);
                const newSkill = await createGlobalSkill(skill.name, newAreaId);
                if (newSkill) {
                  parentSkillMap.set(skill.id, newSkill.id);
                }
              } else {
                console.log(`[SkillsSection] Skill "${skill.name}" already exists in area ${newAreaId}, skipping`);
              }
            } catch (error) {
              console.error(`[SkillsSection] Failed to replicate skill ${skill.id}:`, error);
            }
          }
          
          // Then create subskills
          const subSkillsToCreate = oldAreaGlobalSkills.filter((s: GlobalSkill) => s.parentSkillId && parentSkillMap.has(s.parentSkillId));
          for (const skill of subSkillsToCreate) {
            const newParentId = parentSkillMap.get(skill.parentSkillId!);
            if (newParentId) {
              try {
                // Check if subskill already exists in the new area with the same parent
                const subskillAlreadyExists = globalSkills.some(s => {
                  return s.name === skill.name && s.areaId === newAreaId && s.parentSkillId === newParentId;
                });
                
                if (!subskillAlreadyExists) {
                  console.log(`[SkillsSection] Creating copy of subskill "${skill.name}" in new area ${newAreaId}`);
                  await createGlobalSkill(skill.name, newAreaId, undefined, newParentId);
                } else {
                  console.log(`[SkillsSection] Subskill "${skill.name}" already exists in area ${newAreaId}, skipping`);
                }
              } catch (error) {
                console.error(`[SkillsSection] Failed to replicate subskill ${skill.id}:`, error);
              }
            }
          }
        }
      }
      
      // If new projects are being added, replicate global skills from old projects to new projects
      if (newProjectsAdded.length > 0 && oldProjectIds.size > 0) {
        console.log('[SkillsSection] Replicating global skills to new projects:', newProjectsAdded);
        
        // Get global skills from all old projects (including subskills)
        const oldProjectGlobalSkills = globalSkills.filter((s: GlobalSkill) => {
          const isFromOldProject = s.projectId && oldProjectIds.has(s.projectId);
          return isFromOldProject;
        });
        
        // For each new project, create copies of the global skills
        for (const newProjectId of newProjectsAdded) {
          // Create parent skills first
          const parentSkillsToCreate = oldProjectGlobalSkills.filter((s: GlobalSkill) => !s.parentSkillId);
          const parentSkillMap = new Map<string, string>(); // Maps old skill ID to new skill ID
          
          for (const skill of parentSkillsToCreate) {
            try {
              // Check if skill already exists in the new project
              const skillAlreadyExists = globalSkills.some(s => {
                return s.name === skill.name && s.projectId === newProjectId && !s.parentSkillId;
              });
              
              if (!skillAlreadyExists) {
                console.log(`[SkillsSection] Creating copy of skill "${skill.name}" in new project ${newProjectId}`);
                const newSkill = await createGlobalSkill(skill.name, undefined, newProjectId);
                if (newSkill) {
                  parentSkillMap.set(skill.id, newSkill.id);
                }
              } else {
                console.log(`[SkillsSection] Skill "${skill.name}" already exists in project ${newProjectId}, skipping`);
              }
            } catch (error) {
              console.error(`[SkillsSection] Failed to replicate skill ${skill.id}:`, error);
            }
          }
          
          // Then create subskills
          const subSkillsToCreate = oldProjectGlobalSkills.filter((s: GlobalSkill) => s.parentSkillId && parentSkillMap.has(s.parentSkillId));
          for (const skill of subSkillsToCreate) {
            const newParentId = parentSkillMap.get(skill.parentSkillId!);
            if (newParentId) {
              try {
                // Check if subskill already exists in the new project with the same parent
                const subskillAlreadyExists = globalSkills.some(s => {
                  return s.name === skill.name && s.projectId === newProjectId && s.parentSkillId === newParentId;
                });
                
                if (!subskillAlreadyExists) {
                  console.log(`[SkillsSection] Creating copy of subskill "${skill.name}" in new project ${newProjectId}`);
                  await createGlobalSkill(skill.name, undefined, newProjectId, newParentId);
                } else {
                  console.log(`[SkillsSection] Subskill "${skill.name}" already exists in project ${newProjectId}, skipping`);
                }
              } catch (error) {
                console.error(`[SkillsSection] Failed to replicate subskill ${skill.id}:`, error);
              }
            }
          }
        }
      }
      
      // Refetch if any changes were made
      if (newAreasAdded.length > 0 || newProjectsAdded.length > 0) {
        refetchGlobalSkills();
      }
      
      setLegacySkillAssociations(prev => {
        const updated = { ...prev };
        const arr = updated[selectedLegacySkill] || [];
        // Remove all previous associations for this skill
        let newArr: Array<{ type: "area" | "project"; id: string }> = [];
        newArr = [
          ...selectedAreaIds.map(id => ({ type: "area" as const, id })),
          ...selectedProjectIds.map(id => ({ type: "project" as const, id }))
        ];
        updated[selectedLegacySkill] = newArr;
        localStorage.setItem("legacySkillAssociations", JSON.stringify(updated));
        return updated;
      });
    }
    setLegacySkillDialogOpen(false);
    setSelectedLegacySkill(null);
    setSelectedSourceType(null);
    setSelectedAreaIds([]);
    setSelectedProjectIds([]);
  };
  
  const handleRemoveAssociation = () => {
    if (selectedLegacySkill) {
      setLegacySkillAssociations(prev => {
        const updated = { ...prev };
        updated[selectedLegacySkill] = [];
        localStorage.setItem("legacySkillAssociations", JSON.stringify(updated));
        return updated;
      });
    }
    setLegacySkillDialogOpen(false);
    setSelectedLegacySkill(null);
    setSelectedSourceType(null);
    setSelectedAreaIds([]);
    setSelectedProjectIds([]);
  };
  
  // Auto-complete skills that have reached their XP goal
  const autoCompleteReachedSkills = useCallback(async (skillsToCheck: GlobalSkill[]) => {
    for (const skill of skillsToCheck) {
      if (skill.goalXp > 0 && !skill.completed && skill.currentXp >= skill.goalXp) {
        console.log('[autoComplete] Skill reached goal - auto-completing:', skill.name, skill.currentXp, '>=', skill.goalXp);
        try {
          await fetch(`/api/global-skills/${skill.id}/complete`, { method: "PATCH" });
        } catch (error) {
          console.error('[autoComplete] Error completing skill:', error);
        }
      }
    }
  }, []);
  
  // Helper to get area/project name for display
  const getAssociationNames = (skillName: string) => {
    const assocs = legacySkillAssociations[skillName] || [];
    return assocs.map(assoc => {
      if (assoc.type === "area") {
        const area = areas.find((a: Area) => a.id === assoc.id);
        return area ? area.name : null;
      } else {
        const project = allProjects.find(p => p.id === assoc.id);
        return project ? project.name : null;
      }
    }).filter(Boolean);
  };
  
  useEffect(() => {
    const loadLegacySkills = () => {
      const stored = localStorage.getItem("skillsProgress");
      if (stored) {
        try {
          let loaded = JSON.parse(stored);
          
          // Clean up "0" prefix from all skill names
          let hasChanges = false;
          const cleaned: Record<string, LegacySkill> = {};
          
          for (const [key, skill] of Object.entries(loaded) as Array<[string, unknown]>) {
            if (typeof key === 'string' && key.startsWith('0') && key !== '0') {
              // Remove "0" prefix from key/skill name
              const cleanedKey = key.substring(1);
              const cleanedSkill = { ...skill as LegacySkill };
              if (cleanedSkill.name && cleanedSkill.name.startsWith('0')) {
                cleanedSkill.name = cleanedSkill.name.substring(1);
              }
              cleaned[cleanedKey] = cleanedSkill;
              hasChanges = true;
              console.log('[loadLegacySkills] Cleaned skill name:', key, '→', cleanedKey);
            } else {
              cleaned[key] = skill as LegacySkill;
            }
          }
          
          if (hasChanges) {
            console.log('[loadLegacySkills] Cleaned legacy skills (removed "0" prefix):', cleaned);
            localStorage.setItem("skillsProgress", JSON.stringify(cleaned));
            setLegacySkills(cleaned);
          } else {
            console.log('[loadLegacySkills] Loaded from localStorage:', loaded);
            setLegacySkills(loaded as Record<string, LegacySkill>);
          }
        } catch (e) {
          console.error("Error parsing legacy skills:", e);
          setLegacySkills({});
        }
      } else {
        console.log('[loadLegacySkills] No data in localStorage, starting empty');
        setLegacySkills({});
      }
    };
    loadLegacySkills();
  }, []);
  
  // XP per level calculation (same formula as backend)
  // 100 xp por nivel, igual en todos (ver lib/skill-xp.ts).
  const calculateXpForLevel = (level: number) => (level - 1) * XP_PER_LEVEL;
  
  const calculateXpProgress = (currentXp: number, level: number) => {
    const xpForCurrentLevel = calculateXpForLevel(level);
    const xpForNextLevel = calculateXpForLevel(level + 1);
    const xpNeeded = xpForNextLevel - xpForCurrentLevel;
    const xpProgress = currentXp - xpForCurrentLevel;
    return Math.min((xpProgress / xpNeeded) * 100, 100);
  };
  
  // Legacy XP calculation (500 XP per level)
  const calculateLegacyXpProgress = (currentXp: number, level: number) => {
    const xpInCurrentLevel = currentXp % xpPerLevel;
    return (xpInCurrentLevel / xpPerLevel) * 100;
  };

  const formatCompletedDate = (dateString: string | null | undefined): string => {
    if (!dateString) return 'Unknown';
    try {
      const date = new Date(dateString);
      return new Intl.DateTimeFormat('es-AR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      }).format(date);
    } catch {
      return dateString;
    }
  };
  
  // Get GlobalSkills that belong to a legacy skill's associated area or project
  const getGlobalSkillsForLegacySkill = (skillName: string): GlobalSkill[] => {
    const associations = Array.isArray(legacySkillAssociations[skillName]) ? legacySkillAssociations[skillName] : [];
    const areaIds = associations.filter(a => a.type === 'area').map(a => a.id);
    const projectIds = associations.filter(a => a.type === 'project').map(a => a.id);
    const matched = globalSkills.filter((s: GlobalSkill) => {
      const isFromArea = s.areaId && areaIds.includes(s.areaId);
      const isFromProject = s.projectId && projectIds.includes(s.projectId);
      return (isFromArea || isFromProject) && !s.parentSkillId;
    });
    if (skillName === 'Música') {
      console.log('[getGlobalSkillsForLegacySkill] Música:', JSON.stringify({areaIds, globalSkillsCount: globalSkills.length, matched: matched.map((m: GlobalSkill) => ({ id: m.id, name: m.name, areaId: m.areaId }))}));
    }
    return matched;
  };
  
  // Get all area IDs that are associated with legacy skills
  const legacyAreaIds = Object.values(legacySkillAssociations)
    .flatMap(arr => Array.isArray(arr) ? arr.filter(a => a.type === 'area').map(a => a.id) : []);
  
  // Filter parent skills (not subskills) - exclude those belonging to legacy skill areas
  const parentSkills = globalSkills.filter((s: GlobalSkill) => !s.parentSkillId && !s.completed && !legacyAreaIds.includes(s.areaId || ''));
  
  // Helper function to adjust menu position to stay within viewport
  const adjustMenuPosition = (x: number, y: number): { x: number; y: number } => {
    const MENU_WIDTH = 200;
    const MENU_HEIGHT = 120;
    const PADDING = 10;
    
    let adjustedX = x;
    let adjustedY = y;
    
    // Adjust horizontal position
    if (x + MENU_WIDTH + PADDING > window.innerWidth) {
      adjustedX = Math.max(PADDING, window.innerWidth - MENU_WIDTH - PADDING);
    }
    
    // Adjust vertical position
    if (y + MENU_HEIGHT + PADDING > window.innerHeight) {
      adjustedY = Math.max(PADDING, window.innerHeight - MENU_HEIGHT - PADDING);
    }
    
    return { x: adjustedX, y: adjustedY };
  };
  
  // Get subskills for a parent
  const getSubSkillsOf = (parentId: string) => globalSkills.filter((s: GlobalSkill) => s.parentSkillId === parentId);
  
  // Get all available areas including legacy ones
  const getAllAvailableAreas = (): any[] => {
    const result: Array<{id: string; name: string; icon: string; isLegacy: boolean}> = [];
    
    // Add regular areas
    areas.forEach((area: Area) => {
      result.push({ id: area.id, name: area.name, icon: area.icon, isLegacy: false });
    });
    
    // Add legacy areas from legacySkillAssociations
    Object.keys(legacySkillAssociations).forEach(skillName => {
      const associations = legacySkillAssociations[skillName] || [];
      const areaAssocs = associations.filter(a => a.type === 'area');
      if (areaAssocs.length > 0) {
        const areaId = areaAssocs[0].id;
        // Don't duplicate if already in areas
        if (!result.some(a => a.id === areaId)) {
          result.push({ id: areaId, name: skillName, icon: '🎵', isLegacy: true });
        }
      }
    });
    
    return result;
  };
  
  // Get all available projects including legacy ones
  const getAllAvailableProjects = () => {
    const result: Array<{id: string; name: string; icon: string; isLegacy: boolean}> = [];
    
    // Add regular projects
    allProjects.forEach(project => {
      result.push({ id: project.id, name: project.name, icon: project.icon, isLegacy: false });
    });
    
    // Add legacy projects from legacySkillAssociations
    Object.keys(legacySkillAssociations).forEach(skillName => {
      const associations = legacySkillAssociations[skillName] || [];
      const projectAssocs = associations.filter(a => a.type === 'project');
      if (projectAssocs.length > 0) {
        const projectId = projectAssocs[0].id;
        // Don't duplicate if already in projects
        if (!result.some(p => p.id === projectId)) {
          result.push({ id: projectId, name: skillName, icon: '⚔️', isLegacy: true });
        }
      }
    });
    
    return result;
  };
  
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editType, setEditType] = useState<"learning" | "tool" | "thought" | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSentence, setEditSentence] = useState("");
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPress = useRef(false);

  // Refetch global skills and legacy skills when XP is added or skill is created
  useLayoutEffect(() => {
    const handleSkillXpAdded = async () => {
      console.log('[SkillsSection] === skillXpAdded event RECEIVED - refetching global skills ===');
      await refetchGlobalSkills();
      
      // Check for auto-completion after refetch
      const freshSkills = await fetch("/api/global-skills", {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
      }).then(r => r.json()).catch(() => []);
      
      if (freshSkills && freshSkills.length > 0) {
        await autoCompleteReachedSkills(freshSkills);
      }
      
      // Also reload legacy skills
      const stored = localStorage.getItem("skillsProgress");
      if (stored) {
        try {
          setLegacySkills(JSON.parse(stored));
        } catch (e) {
          console.error("Error reloading legacy skills:", e);
        }
      }
    };
    
    const handleGlobalSkillCreated = () => {
      console.log('[SkillsSection] === globalSkillCreated event RECEIVED - refetching global skills ===');
      refetchGlobalSkills();
    };

    window.addEventListener('skillXpAdded', handleSkillXpAdded);
    window.addEventListener('globalSkillCreated', handleGlobalSkillCreated);
    return () => {
      window.removeEventListener('skillXpAdded', handleSkillXpAdded);
      window.removeEventListener('globalSkillCreated', handleGlobalSkillCreated);
    };
  }, [refetchGlobalSkills, autoCompleteReachedSkills]);

  // Mutations for delete
  const deleteLearning = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/journal/learnings/${id}`, { method: "DELETE" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/learnings"] }),
  });

  const deleteTool = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/journal/tools/${id}`, { method: "DELETE" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/tools"] }),
  });

  const deleteThought = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/journal/thoughts/${id}`, { method: "DELETE" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/thoughts"] }),
  });

  // Mutations for edit
  const updateLearning = useMutation({
    mutationFn: async (data: { id: string; title: string; sentence: string }) => {
      console.log('[SkillsSection] Updating learning:', data);
      const response = await fetch(`/api/journal/learnings/${data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: data.title, sentence: data.sentence }),
      });
      console.log('[SkillsSection] Update response status:', response.status);
      console.log('[SkillsSection] Update response headers:', response.headers);
      
      const text = await response.text();
      console.log('[SkillsSection] Update response text:', text.substring(0, 200));
      
      if (!response.ok) {
        console.error('[SkillsSection] Update error response:', text);
        throw new Error(`Failed to update learning: ${response.status} - ${text.substring(0, 100)}`);
      }
      
      try {
        const result = JSON.parse(text);
        console.log('[SkillsSection] Update success:', result);
        return result;
      } catch (e) {
        console.error('[SkillsSection] Failed to parse JSON response:', e, 'text:', text.substring(0, 200));
        throw new Error(`Invalid JSON response: ${text.substring(0, 100)}`);
      }
    },
    onSuccess: () => {
      console.log('[SkillsSection] Update mutation success');
      queryClient.invalidateQueries({ queryKey: ["/api/journal/learnings"] });
      setEditingId(null);
      setEditType(null);
      setEditTitle("");
      setEditSentence("");
    },
    onError: (error) => {
      console.error('[SkillsSection] Update mutation error:', error);
    },
  });

  const updateTool = useMutation({
    mutationFn: async (data: { id: string; title: string; sentence: string }) => {
      console.log('[SkillsSection] Updating tool:', data);
      const response = await fetch(`/api/journal/tools/${data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: data.title, sentence: data.sentence }),
      });
      console.log('[SkillsSection] Update response status:', response.status);
      console.log('[SkillsSection] Update response headers:', response.headers);
      
      const text = await response.text();
      console.log('[SkillsSection] Update response text:', text.substring(0, 200));
      
      if (!response.ok) {
        console.error('[SkillsSection] Update error response:', text);
        throw new Error(`Failed to update tool: ${response.status} - ${text.substring(0, 100)}`);
      }
      
      try {
        const result = JSON.parse(text);
        console.log('[SkillsSection] Update success:', result);
        return result;
      } catch (e) {
        console.error('[SkillsSection] Failed to parse JSON response:', e, 'text:', text.substring(0, 200));
        throw new Error(`Invalid JSON response: ${text.substring(0, 100)}`);
      }
    },
    onSuccess: () => {
      console.log('[SkillsSection] Update mutation success');
      queryClient.invalidateQueries({ queryKey: ["/api/journal/tools"] });
      setEditingId(null);
      setEditType(null);
      setEditTitle("");
      setEditSentence("");
    },
    onError: (error) => {
      console.error('[SkillsSection] Update mutation error:', error);
    },
  });

  const updateThought = useMutation({
    mutationFn: async (data: { id: string; title: string; sentence: string }) => {
      console.log('[SkillsSection] Updating thought:', data);
      const response = await fetch(`/api/journal/thoughts/${data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: data.title, sentence: data.sentence }),
      });
      console.log('[SkillsSection] Update response status:', response.status);
      console.log('[SkillsSection] Update response headers:', response.headers);
      
      const text = await response.text();
      console.log('[SkillsSection] Update response text:', text.substring(0, 200));
      
      if (!response.ok) {
        console.error('[SkillsSection] Update error response:', text);
        throw new Error(`Failed to update thought: ${response.status} - ${text.substring(0, 100)}`);
      }
      
      try {
        const result = JSON.parse(text);
        console.log('[SkillsSection] Update success:', result);
        return result;
      } catch (e) {
        console.error('[SkillsSection] Failed to parse JSON response:', e, 'text:', text.substring(0, 200));
        throw new Error(`Invalid JSON response: ${text.substring(0, 100)}`);
      }
    },
    onSuccess: () => {
      console.log('[SkillsSection] Update mutation success');
      queryClient.invalidateQueries({ queryKey: ["/api/journal/thoughts"] });
      setEditingId(null);
      setEditType(null);
      setEditTitle("");
      setEditSentence("");
    },
    onError: (error) => {
      console.error('[SkillsSection] Update mutation error:', error);
    },
  });

  // Long press handlers
  const handleActivityLongPressStart = (e: React.TouchEvent | React.MouseEvent, activityId: string) => {
    console.log('[SkillsSection] Long press started on:', activityId);
    e.stopPropagation();
    isLongPress.current = false;
    longPressTimer.current = setTimeout(() => {
      console.log('[SkillsSection] Long press completed, setting selectedActivityId:', activityId);
      isLongPress.current = true;
      setSelectedActivityId(activityId);
    }, 500);
  };

  const handleActivityLongPressEnd = () => {
    console.log('[SkillsSection] Long press ended');
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleDelete = (activityId: string, activityType: "learning" | "tool" | "thought") => {
    console.log('[SkillsSection] Deleting', activityType, activityId);
    if (activityType === "learning") {
      deleteLearning.mutate(activityId);
    } else if (activityType === "tool") {
      deleteTool.mutate(activityId);
    } else if (activityType === "thought") {
      deleteThought.mutate(activityId);
    }
    setSelectedActivityId(null);
  };

  const handleEditStart = (activity: any) => {
    setEditingId(activity.id);
    setEditType(activity.type);
    setEditTitle(activity.title);
    setEditSentence(activity.sentence);
    setSelectedActivityId(null);
  };

  const handleEditSave = () => {
    console.log('[SkillsSection] handleEditSave called:', { editingId, editType, editTitle, editSentence });
    if (!editingId || !editType) {
      console.error('[SkillsSection] Missing editingId or editType');
      return;
    }
    if (editType === "learning") {
      updateLearning.mutate({ id: editingId, title: editTitle, sentence: editSentence });
    } else if (editType === "tool") {
      updateTool.mutate({ id: editingId, title: editTitle, sentence: editSentence });
    } else if (editType === "thought") {
      updateThought.mutate({ id: editingId, title: editTitle, sentence: editSentence });
    }
  };

  const handleEditCancel = () => {
    setEditingId(null);
    setEditType(null);
    setEditTitle("");
    setEditSentence("");
  };

  // Handlers for create skill long-press
  const handleCreateSkillPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    createSkillLongPressTimer.current = setTimeout(() => {
      console.log('[SkillsSection] Long press on Skills Progress header - opening create skill dialog');
      setIsCreateSkillDialogOpen(true);
    }, 400);
  };

  const handleCreateSkillPointerUp = () => {
    if (createSkillLongPressTimer.current) {
      clearTimeout(createSkillLongPressTimer.current);
      createSkillLongPressTimer.current = null;
    }
  };

  const handleCreateSkill = async () => {
    if (newSkillName.trim()) {
      try {
        const skillName = newSkillName.trim();
        const areaId = newSkillAreaId || undefined;
        const projectId = newSkillProjectId || undefined;
        const parentId = skillCreationMode === 'subskill' ? parentSkillForSubskill || undefined : undefined;
        
        // Check if skill already exists in the same area/project
        const skillAlreadyExists = globalSkills.some(s => {
          const sameArea = s.areaId === areaId && areaId !== undefined;
          const sameProject = s.projectId === projectId && projectId !== undefined;
          const sameName = s.name === skillName && !s.parentSkillId;
          return sameName && (sameArea || sameProject);
        });
        
        if (skillAlreadyExists) {
          console.log('[SkillsSection] Skill already exists:', { skillName, areaId, projectId });
          alert(`Skill "${skillName}" already exists in this area/quest`);
          return;
        }
        
        console.log('[SkillsSection] Creating new global skill:', skillName, { areaId, projectId, parentId });
        await createGlobalSkill(skillName, areaId, projectId, parentId);
        setNewSkillName("");
        setNewSkillAreaId("");
        setNewSkillProjectId("");
        setParentSkillForSubskill("");
        setSkillCreationMode(null);
        setIsCreateSkillDialogOpen(false);
        await refetchGlobalSkills();
        console.log('[SkillsSection] After refetch, globalSkills count:', globalSkills.length);
      } catch (error) {
        console.error('[SkillsSection] Error creating skill:', error);
      }
    }
  };

  const activityFeed = [
    ...journalLearnings.map((learning) => ({
      id: learning.id,
      type: "learning" as const,
      title: learning.title,
      sentence: learning.sentence,
    })),
    ...journalTools.map((tool) => ({
      id: tool.id,
      type: "tool" as const,
      title: tool.title,
      sentence: tool.sentence,
    })),
    ...journalThoughts.map((thought) => ({
      id: thought.id,
      type: "thought" as const,
      title: thought.title,
      sentence: thought.sentence,
    })),
  ]
    .filter((activity) => {
      // Exclude items with XP in title or sentence
      const titleHasXP = activity.title.toLowerCase().includes("xp");
      const sentenceHasXP = activity.sentence.toLowerCase().includes("xp");
      return !(titleHasXP || sentenceHasXP);
    })
    .sort((a, b) => {
      const dateA = a.id ? new Date(a.id).getTime() : 0;
      const dateB = b.id ? new Date(b.id).getTime() : 0;
      return dateB - dateA;
    });

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 minimal-scrollbar">
        <div className="space-y-6 pr-3 sm:pr-4">
          {/* Top Section: Skills Progress with Accordions */}
          <div className="bg-zinc-800/30 rounded border border-zinc-700/50 p-4">
            <div 
              className="mb-3 pb-2 border-b border-zinc-700/50 select-none flex items-center justify-between"
              onPointerDown={handleCreateSkillPointerDown}
              onPointerUp={handleCreateSkillPointerUp}
              onPointerCancel={handleCreateSkillPointerUp}
              onPointerLeave={handleCreateSkillPointerUp}
            >
              <div>
                <span className="text-xs text-zinc-500 uppercase tracking-wider">Skills Progress</span>
                <div className="h-px w-8 bg-gradient-to-r from-zinc-600 to-transparent mt-1" />
              </div>
              {(() => {
                const completedCount = globalSkills.filter(s => s.completed).length;
                return (
                  <Button 
                    onClick={() => setLongTermModalOpen(true)}
                    size="sm"
                    variant="outline"
                    className="h-8 gap-2 bg-amber-900/20 border-amber-600/40 hover:bg-amber-800/30 text-amber-400 hover:text-amber-300"
                  >
                    <Star className="h-4 w-4" />
                    <span className="text-xs font-medium">Long-term {completedCount > 0 && `(${completedCount})`}</span>
                  </Button>
                );
              })()}
            </div>
            
            <div className="space-y-4">
              {/* Legacy Skills as Accordions (with associated GlobalSkills underneath) */}
              {Object.keys(legacySkills).length > 0 && (
                <Accordion type="multiple" className="space-y-2">
                  {Object.keys(legacySkills).map((skillName) => {
                    const skill: LegacySkill = legacySkills[skillName] || { name: skillName, currentXp: 0, level: 1, goalXp: 0, completed: false, completedAt: null };
                    const xpProgress = calculateLegacyXpProgress(skill.currentXp, skill.level);
                    const associationNames = getAssociationNames(skillName);
                    const associationName = associationNames.length > 0 ? associationNames[0] : null;
                    const additionalCount = Math.max(0, associationNames.length - 1);
                    const isPressing = pressingSkill === skillName;
                    const linkedGlobalSkills = getGlobalSkillsForLegacySkill(skillName);
                    const incompleteLinkedSkills = linkedGlobalSkills.filter(s => !s.completed);
                    
                    return (
                      <AccordionItem key={skillName} value={skillName} className={cn("rounded-lg", skill.completed ? "border-amber-400 border-2 bg-amber-900/10" : "border-zinc-700/50 bg-zinc-800/20")}>
                        <AccordionTrigger className={cn("px-3 py-2 hover:no-underline rounded-t-lg", skill.completed ? "hover:bg-amber-800/20" : "hover:bg-zinc-700/20")}>
                          <div 
                            className={cn(
                              "flex-1 pr-4",
                              isPressing && "bg-purple-500/20"
                            )}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              handleLegacySkillPointerDown(e, skillName);
                            }}
                            onPointerUp={(e) => handleLegacySkillPointerUp(e)}
                            onPointerCancel={(e) => handleLegacySkillPointerCancel(e)}
                            onPointerLeave={(e) => handleLegacySkillPointerUp(e)}
                            onContextMenu={(e) => e.preventDefault()}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className={cn("text-sm font-medium", skill.completed ? "text-amber-300" : "text-zinc-100")}>
                                {!!skill.completed && <Star className="h-4 w-4 inline mr-1 text-amber-400" />}
                                {skill.name}
                              </span>
                              <span className={cn("text-xs", skill.completed ? "text-amber-400" : "text-zinc-400")}>
                                Lv.<span className="font-bold text-zinc-100">{skill.level}</span>
                                <span className="ml-2">{skill.currentXp}xp</span>
                              </span>
                            </div>
                            {!!skill.completed && skill.completedAt && (
                              <p className="text-xs text-amber-600/80 mb-1">✓ {formatCompletedDate(skill.completedAt)}</p>
                            )}
                            <div className={cn("w-full rounded h-2 overflow-hidden", skill.completed ? "border border-amber-500/50 bg-amber-950/30" : "bg-zinc-700/30 border border-zinc-600/50")}>
                              <div
                                className={cn("h-full transition-all duration-300", skill.completed ? "bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400" : "bg-gradient-to-r from-purple-600 via-purple-500 to-purple-400")}
                                style={{ width: `${xpProgress}%` }}
                              />
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="px-3 pb-3">
                          {linkedGlobalSkills.length === 0 ? (
                            <p className="text-xs text-zinc-500 py-2">
                              {Array.isArray(legacySkillAssociations[skillName]) && legacySkillAssociations[skillName].length > 0 ? "No subskills yet. Add skills from area subtitle." : "Long press to link or delete."}
                            </p>
                          ) : (
                            <div className="space-y-2 pl-3 border-l-2 border-zinc-700/50">
                              {incompleteLinkedSkills.map((globalSkill: GlobalSkill) => {
                                const visibleSubSkillLevel = getVisibleSkillLevel(globalSkill);
                                const subXpProgress = calculateXpProgress(globalSkill.currentXp, visibleSubSkillLevel);
                                return (
                                  <div key={globalSkill.id} className={cn("space-y-1 rounded p-2", globalSkill.completed ? "border-l-2 border-amber-400 bg-amber-900/15" : "")}>
                                    <div className="flex items-center justify-between">
                                      <span className={cn("text-sm", globalSkill.completed ? "text-amber-300 font-medium" : "text-zinc-200")}>
                                        {!!globalSkill.completed && <Star className="h-3 w-3 inline mr-1 text-amber-400" />}
                                        {globalSkill.name}
                                      </span>
                                      <span className={cn("text-xs", globalSkill.completed ? "text-amber-400" : "text-zinc-400")}>
                                        Lv.<span className="font-medium">{visibleSubSkillLevel}</span>
                                        <span className="ml-1.5">{globalSkill.currentXp}xp</span>
                                      </span>
                                    </div>
                                    {!!globalSkill.completed && globalSkill.completedAt && (
                                      <p className="text-xs text-amber-600/80">✓ {formatCompletedDate(globalSkill.completedAt)}</p>
                                    )}
                                    <div className={cn("w-full rounded h-1.5 overflow-hidden", globalSkill.completed ? "border border-amber-500/30 bg-amber-950/20" : "bg-zinc-700/30 border border-zinc-600/40")}>
                                      <div
                                        className={cn("h-full transition-all duration-300", globalSkill.completed ? "bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400" : "bg-gradient-to-r from-green-600 via-green-500 to-green-400")}
                                        style={{ width: `${subXpProgress}%` }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              )}
              
              {/* New GlobalSkills with Accordions */}
              {globalSkillsLoading ? (
                <div className="text-sm text-zinc-500 py-2">Loading new skills...</div>
              ) : parentSkills.length > 0 ? (
                <Accordion type="multiple" className="space-y-2">
                  {parentSkills.map((skill: GlobalSkill) => {
                    const subSkills = getSubSkillsOf(skill.id).filter(s => !s.completed);
                    const visibleSkillLevel = getVisibleSkillLevel(skill);
                    const xpProgress = calculateXpProgress(skill.currentXp, visibleSkillLevel);
                    const isPressing = pressingGlobalSkill === skill.id;
                    
                    return (
                      <AccordionItem key={skill.id} value={skill.id} className={cn("rounded-lg", skill.completed ? "border-amber-400 border-2 bg-amber-900/10" : "border-zinc-700/50 bg-zinc-800/20")}>
                        <AccordionTrigger className={cn("px-3 py-2 hover:no-underline rounded-t-lg", skill.completed ? "hover:bg-amber-800/20" : "hover:bg-zinc-700/20")}>
                          <div 
                            className={cn("flex-1 pr-4", isPressing && "bg-purple-500/20")}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              handleGlobalSkillPointerDown(e, skill.id);
                            }}
                            onPointerUp={(e) => handleGlobalSkillPointerUp(e)}
                            onPointerCancel={(e) => handleGlobalSkillPointerCancel(e)}
                            onPointerLeave={(e) => handleGlobalSkillPointerUp(e)}
                            onContextMenu={(e) => e.preventDefault()}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className={cn("text-sm font-medium", skill.completed ? "text-amber-300" : "text-zinc-100")}>
                                {!!skill.completed && <Star className="h-4 w-4 inline mr-1 text-amber-400" />}
                                {skill.name}
                              </span>
                              <span className={cn("text-xs", skill.completed ? "text-amber-400" : "text-zinc-400")}>
                                Lv.<span className="font-bold">{visibleSkillLevel}</span>
                                <span className="ml-2">{skill.currentXp}xp</span>
                              </span>
                            </div>
                            {!!skill.completed && skill.completedAt && (
                              <p className="text-xs text-amber-600/80 mb-1">✓ {formatCompletedDate(skill.completedAt)}</p>
                            )}
                            <div className={cn("w-full rounded h-1.5 overflow-hidden", skill.completed ? "border border-amber-500/50 bg-amber-950/30" : "bg-zinc-700/30 border border-zinc-600/40")}>
                              <div
                                className={cn("h-full transition-all duration-300", skill.completed ? "bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400" : "bg-gradient-to-r from-blue-600 via-blue-500 to-blue-400")}
                                style={{ width: `${xpProgress}%` }}
                              />
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent className="px-3 pb-3">
                          {subSkills.length === 0 ? (
                            <p className="text-xs text-zinc-500 py-2">No subskills yet</p>
                          ) : (
                            <div className="space-y-2 pl-3 border-l-2 border-zinc-700/50">
                              {subSkills.map((subSkill: GlobalSkill) => {
                                const visibleSubSkillLevel = getVisibleSkillLevel(subSkill);
                                const subXpProgress = calculateXpProgress(subSkill.currentXp, visibleSubSkillLevel);
                                const isPressingThisSubskill = pressingSubskill === subSkill.id;
                                return (
                                  <div 
                                    key={subSkill.id} 
                                    className={cn("space-y-1 rounded p-2", subSkill.completed ? "border-l-2 border-amber-400 bg-amber-900/15" : "", isPressingThisSubskill && "bg-purple-500/20")}
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      handleSubSkillPointerDown(e, subSkill.id);
                                    }}
                                    onPointerUp={(e) => handleSubSkillPointerUp(e)}
                                    onPointerCancel={(e) => handleSubSkillPointerCancel(e)}
                                    onPointerLeave={(e) => handleSubSkillPointerUp(e)}
                                    onContextMenu={(e) => e.preventDefault()}
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className={cn("text-sm", subSkill.completed ? "text-amber-300 font-medium" : "text-zinc-200")}>
                                        {!!subSkill.completed && <Star className="h-3 w-3 inline mr-1 text-amber-400" />}
                                        {subSkill.name}
                                      </span>
                                      <span className={cn("text-xs", subSkill.completed ? "text-amber-400" : "text-zinc-400")}>
                                        Lv.<span className="font-medium">{visibleSubSkillLevel}</span>
                                        <span className="ml-1.5">{subSkill.currentXp}xp</span>
                                      </span>
                                    </div>
                                    {!!subSkill.completed && subSkill.completedAt && (
                                      <p className="text-xs text-amber-600/80">✓ {formatCompletedDate(subSkill.completedAt)}</p>
                                    )}
                                    <div className={cn("w-full rounded h-1.5 overflow-hidden", subSkill.completed ? "border border-amber-500/30 bg-amber-950/20" : "bg-zinc-700/30 border border-zinc-600/40")}>
                                      <div
                                        className={cn("h-full transition-all duration-300", subSkill.completed ? "bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400" : "bg-gradient-to-r from-green-600 via-green-500 to-green-400")}
                                        style={{ width: `${subXpProgress}%` }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              ) : (
                <p className="text-xs text-zinc-500 py-2">No skills yet. Create skills from area subtitles.</p>
              )}
            </div>
          </div>

          {/* Bottom Section: Activity Feed */}
          <div className="bg-zinc-800/30 rounded border border-zinc-700/50 p-4">
            <div className="mb-3 pb-2 border-b border-zinc-700/50">
              <span className="text-xs text-zinc-500 uppercase tracking-wider">{activityFeed.length} activities</span>
              <div className="h-px w-8 bg-gradient-to-r from-zinc-600 to-transparent mt-1" />
            </div>
            {activityFeed.length === 0 ? (
              <div className="text-sm text-zinc-500 py-4">No activities yet</div>
            ) : (
              <div className="space-y-2">
                {activityFeed.map((activity) => (
                  <div
                    key={activity.id}
                    data-activity-id={activity.id}
                    data-activity-type={activity.type}
                    onTouchStart={(e) => {
                      const id = (e.currentTarget as HTMLElement).dataset.activityId;
                      if (id) handleActivityLongPressStart(e, id);
                    }}
                    onTouchEnd={handleActivityLongPressEnd}
                    onTouchCancel={handleActivityLongPressEnd}
                    onMouseDown={(e) => {
                      const id = (e.currentTarget as HTMLElement).dataset.activityId;
                      if (id) handleActivityLongPressStart(e, id);
                    }}
                    onMouseUp={handleActivityLongPressEnd}
                    onMouseLeave={handleActivityLongPressEnd}
                    className="relative group bg-zinc-700/20 rounded p-3 border border-zinc-700/30 hover:border-zinc-600/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-2">
                      {activity.type === "learning" ? (
                        <Lightbulb className="h-4 w-4 text-yellow-500 mt-0.5 flex-shrink-0" />
                      ) : activity.type === "tool" ? (
                        <Wrench className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
                      ) : (
                        <BookOpen className="h-4 w-4 text-purple-500 mt-0.5 flex-shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-zinc-100 font-medium truncate text-sm">{activity.title}</p>
                        <p className="text-zinc-400 text-xs line-clamp-2">{activity.sentence}</p>
                      </div>
                      {selectedActivityId === activity.id && (
                        <div className="flex gap-1 flex-shrink-0">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 hover:bg-zinc-600/50"
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              handleEditStart(activity);
                            }}
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5 text-blue-500" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 hover:bg-zinc-600/50"
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              handleDelete(activity.id, activity.type); 
                            }}
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      <Dialog open={editingId !== null} onOpenChange={(open) => !open && handleEditCancel()}>
        <DialogContent className="bg-zinc-900 border-zinc-700">
          <DialogTitle className="text-zinc-100">
            Edit {editType === "learning" ? "Learning" : editType === "tool" ? "Tool" : "Thought"}
          </DialogTitle>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-title" className="text-zinc-300">Title</Label>
              <Input
                id="edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="bg-zinc-800 border-zinc-700 text-zinc-100"
                placeholder="Enter title"
              />
            </div>
            <div>
              <Label htmlFor="edit-sentence" className="text-zinc-300">Description</Label>
              <Textarea
                id="edit-sentence"
                value={editSentence}
                onChange={(e) => setEditSentence(e.target.value)}
                className="bg-zinc-800 border-zinc-700 text-zinc-100"
                placeholder="Enter description"
                rows={3}
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button
                variant="ghost"
                onClick={handleEditCancel}
                className="text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </Button>
              <Button
                onClick={handleEditSave}
                disabled={updateLearning.isPending || updateTool.isPending}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {updateLearning.isPending || updateTool.isPending ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Legacy Skill Area/Quest Association Dialog */}
      <Dialog open={legacySkillDialogOpen} onOpenChange={(open) => {
        if (!open) {
          setLegacySkillDialogOpen(false);
          setSelectedLegacySkill(null);
          setSelectedSourceType(null);
          setSelectedAreaIds([]);
          setSelectedProjectIds([]);
          setIsEditingGlobalSkill(false);
        }
      }}>
        <DialogContent className="bg-zinc-900 border-zinc-700 max-w-sm">
          <DialogTitle className="text-zinc-100 flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-purple-400" />
            {isEditingGlobalSkill ? "Change" : "Link"} "{selectedLegacySkill}" to Areas/Quests
          </DialogTitle>
          <div className="space-y-4 mt-2">
            {/* Type Selection */}
            <div className="space-y-2">
              <div className="text-xs text-zinc-400 mb-2">
                {isEditingGlobalSkill 
                  ? "✓ Select the new area or quest for this skill" 
                  : "✓ Select one or more areas and/or quests"}
              </div>
              <div className="text-xs text-zinc-400 mb-1">Select Areas</div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {areas.length === 0 ? (
                  <p className="text-sm text-zinc-500 py-2">No areas available</p>
                ) : (
                  areas.map((area: Area) => (
                    <label key={area.id} className="flex items-center gap-2 px-3 py-2 rounded text-sm transition-colors cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedAreaIds.includes(area.id)}
                        onChange={e => {
                          if (isEditingGlobalSkill) {
                            // For global skills, single selection
                            setSelectedAreaIds(e.target.checked ? [area.id] : []);
                            setSelectedProjectIds([]);
                          } else {
                            // For legacy skills, multiple selection
                            setSelectedAreaIds(ids =>
                              e.target.checked ? [...ids, area.id] : ids.filter(id => id !== area.id)
                            );
                          }
                        }}
                        className="accent-purple-500"
                      />
                      <span className="mr-2">{area.icon}</span>
                      {area.name}
                    </label>
                  ))
                )}
              </div>
              <div className="text-xs text-zinc-400 mt-3 mb-1">Select Quests</div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {allProjects.length === 0 ? (
                  <p className="text-sm text-zinc-500 py-2">No quests available</p>
                ) : (
                  allProjects.map(project => (
                    <label key={project.id} className="flex items-center gap-2 px-3 py-2 rounded text-sm transition-colors cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedProjectIds.includes(project.id)}
                        onChange={e => {
                          if (isEditingGlobalSkill) {
                            // For global skills, single selection
                            setSelectedProjectIds(e.target.checked ? [project.id] : []);
                            setSelectedAreaIds([]);
                          } else {
                            // For legacy skills, multiple selection
                            setSelectedProjectIds(ids =>
                              e.target.checked ? [...ids, project.id] : ids.filter(id => id !== project.id)
                            );
                          }
                        }}
                        className="accent-blue-500"
                      />
                      {(() => { const ProjectIcon = extendedIconMap[project.icon] || FolderKanban; return <ProjectIcon className="mr-2 h-4 w-4 inline-block" />; })()}
                      {project.name}
                    </label>
                  ))
                )}
              </div>
            </div>

            {/* Area/Project List */}
            {/* Both area and quest checkboxes are always shown above */}

            {/* Actions */}
            <div className="flex gap-2 justify-between pt-2">
              {!isEditingGlobalSkill && legacySkillAssociations[selectedLegacySkill || ""] && legacySkillAssociations[selectedLegacySkill || ""].length > 0 && (
                <Button
                  variant="ghost"
                  onClick={handleRemoveAssociation}
                  className="text-red-400 hover:text-red-300 hover:bg-red-900/20"
                >
                  Remove All Links
                </Button>
              )}
              <div className="flex gap-2 ml-auto">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setLegacySkillDialogOpen(false);
                    setIsEditingGlobalSkill(false);
                  }}
                  className="text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    if (isEditingGlobalSkill) {
                      handleSaveGlobalSkillArea();
                    } else {
                      handleSaveAssociation();
                    }
                  }}
                  disabled={selectedAreaIds.length === 0 && selectedProjectIds.length === 0}
                  className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50"
                >
                  Save
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create New Global Skill Dialog */}
      <Dialog open={isCreateSkillDialogOpen} onOpenChange={(open) => {
        if (open) {
          // Refetch skills when opening the dialog to ensure we have the latest data
          refetchGlobalSkills();
        } else {
          setNewSkillName("");
          setNewSkillAreaId("");
          setNewSkillProjectId("");
          setParentSkillForSubskill("");
          setSkillCreationMode(null);
        }
        setIsCreateSkillDialogOpen(open);
      }}>
        <DialogContent className="sm:max-w-md bg-zinc-900 border border-zinc-700">
          <VisuallyHidden>
            <DialogTitle>
              {skillCreationMode === null
                ? "Create New Skill"
                : skillCreationMode === 'subskill'
                ? "Create New Subskill"
                : "Create New Skill"}
            </DialogTitle>
          </VisuallyHidden>
          {skillCreationMode === null ? (
            <>
              <div className="space-y-4">
                <div className="border-b border-zinc-700/50 pb-2">
                  <h3 className="font-medium text-zinc-100">Create New Skill</h3>
                  <div className="h-px w-8 bg-gradient-to-r from-zinc-500 to-transparent mt-1" />
                </div>
                <p className="text-sm text-zinc-300">What do you want to create?</p>
                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={() => setSkillCreationMode('subskill')}
                    className="flex-1 bg-zinc-700 hover:bg-zinc-600 text-zinc-100"
                  >
                    Create SUBSKILL
                  </Button>
                  <Button
                    onClick={() => setSkillCreationMode('skill')}
                    className="flex-1 bg-zinc-700 hover:bg-zinc-600 text-zinc-100"
                  >
                    Create SKILL
                  </Button>
                </div>
              </div>
            </>
          ) : skillCreationMode === 'subskill' ? (
            <>
              <div className="space-y-4">
                <div className="border-b border-zinc-700/50 pb-2">
                  <h3 className="font-medium text-zinc-100">Create New Subskill</h3>
                  <div className="h-px w-8 bg-gradient-to-r from-zinc-500 to-transparent mt-1" />
                </div>
                <div className="space-y-2">
                  <label htmlFor="parent-skill" className="text-sm text-zinc-300">Link to Skill</label>
                  <select
                    id="parent-skill"
                    value={parentSkillForSubskill}
                    onChange={(e) => setParentSkillForSubskill(e.target.value)}
                    className="w-full bg-zinc-800 border border-zinc-700 text-zinc-100 rounded px-3 py-2 text-sm focus:outline-none focus:border-zinc-600"
                  >
                    <option value="">Select a skill...</option>
                    {globalSkills
                      .filter(s => !s.parentSkillId)
                      .map(skill => (
                        <option key={skill.id} value={skill.id}>
                          {skill.name}
                        </option>
                      ))}
                  </select>
                </div>
                
                <div className="space-y-2">
                  <label htmlFor="subskill-name" className="text-sm text-zinc-300">Subskill Name</label>
                  <Input
                    id="subskill-name"
                    value={newSkillName}
                    onChange={(e) => setNewSkillName(e.target.value)}
                    placeholder="Limpiar la cocina"
                    className="bg-zinc-800 border-zinc-700 text-zinc-100 placeholder:text-zinc-500"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && parentSkillForSubskill && newSkillName.trim()) {
                        handleCreateSkill();
                      }
                    }}
                    autoFocus
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSkillCreationMode(null);
                      setNewSkillName("");
                      setParentSkillForSubskill("");
                    }}
                    className="text-zinc-400 hover:text-zinc-300"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleCreateSkill}
                    disabled={!newSkillName.trim() || !parentSkillForSubskill}
                    className="bg-zinc-700 hover:bg-zinc-600 text-zinc-200"
                  >
                    Create
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-4">
                <div className="border-b border-zinc-700/50 pb-2">
                  <h3 className="font-medium text-zinc-100">Create New Skill</h3>
                  <div className="h-px w-8 bg-gradient-to-r from-zinc-500 to-transparent mt-1" />
                </div>
                <div className="space-y-2">
                  <label htmlFor="new-skill-name" className="text-sm text-zinc-300">Skill Name</label>
                  <Input
                    id="new-skill-name"
                    value={newSkillName}
                    onChange={(e) => setNewSkillName(e.target.value)}
                    placeholder="e.g. Mathematics"
                    className="bg-zinc-800 border-zinc-700 text-zinc-100 placeholder:text-zinc-500"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        handleCreateSkill();
                      }
                    }}
                    autoFocus
                  />
                </div>
                
                <div className="space-y-2">
                  <label htmlFor="new-skill-area" className="text-sm text-zinc-300">Link to Area (optional)</label>
                  <select
                    id="new-skill-area"
                    value={newSkillAreaId}
                    onChange={(e) => {
                      setNewSkillAreaId(e.target.value);
                      setNewSkillProjectId("");
                    }}
                    className="w-full bg-zinc-800 border border-zinc-700 text-zinc-100 rounded px-3 py-2 text-sm focus:outline-none focus:border-zinc-600"
                  >
                    <option value="">None</option>
                    {getAllAvailableAreas().map(area => (
                      <option key={area.id} value={area.id}>
                        {area.name}
                      </option>
                    ))}
                  </select>
                </div>
                
                <div className="space-y-2">
                  <label htmlFor="new-skill-project" className="text-sm text-zinc-300">Link to Quest (optional)</label>
                  <select
                    id="new-skill-project"
                    value={newSkillProjectId}
                    onChange={(e) => {
                      setNewSkillProjectId(e.target.value);
                      setNewSkillAreaId("");
                    }}
                    className="w-full bg-zinc-800 border border-zinc-700 text-zinc-100 rounded px-3 py-2 text-sm focus:outline-none focus:border-zinc-600"
                  >
                    <option value="">None</option>
                    {getAllAvailableProjects().map(project => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </div>
                
                <div className="flex gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSkillCreationMode(null);
                      setNewSkillName("");
                    }}
                    className="text-zinc-400 hover:text-zinc-300"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleCreateSkill}
                    disabled={!newSkillName.trim()}
                    className="bg-zinc-700 hover:bg-zinc-600 text-zinc-200"
                  >
                    Create
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Unified Skill Context Menu - for both legacy and global skills */}
      {(legacySkillMenuOpen || globalSkillMenuOpen || subskillMenuOpen) && (
        <>
          {/* Modal overlay */}
          <div
            className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center"
            onClick={() => {
              setLegacySkillMenuOpen(null);
              setGlobalSkillMenuOpen(null);
              setSubskillMenuOpen(null);
            }}
            onContextMenu={(e) => e.preventDefault()}
          />
          
          {/* Centered modal menu */}
          <div
            className="fixed z-50 inset-0 flex items-center justify-center pointer-events-none"
          >
            <div className="pointer-events-auto bg-zinc-900 border border-zinc-700 rounded-lg shadow-2xl overflow-hidden">
              {legacySkillMenuOpen && (
                <>
                  <button
                    onClick={() => {
                      const existing = legacySkillAssociations[legacySkillMenuOpen] || [];
                      setSelectedLegacySkill(legacySkillMenuOpen);
                      setSelectedSourceType(null);
                      setSelectedAreaIds(existing.filter(a => a.type === "area").map(a => a.id));
                      setSelectedProjectIds(existing.filter(a => a.type === "project").map(a => a.id));
                      setLegacySkillMenuOpen(null);
                      setLegacySkillDialogOpen(true);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    <FolderOpen className="h-4 w-4" />
                    Link to Area/Quest
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      const skillName = legacySkillMenuOpen;
                      console.log('[MetaButton] Opening meta for legacy skill:', skillName);
                      setSelectedSkillForMeta({ id: skillName, name: skillName });
                      setGoalXpValue(legacySkills[skillName]?.goalXp ? String(legacySkills[skillName].goalXp) : "");
                      setMetaModalOpen(true);
                      setLegacySkillMenuOpen(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-blue-400 hover:bg-blue-900/20 hover:text-blue-300 transition-colors flex items-center gap-2 whitespace-nowrap border-t border-zinc-700"
                  >
                    <Target className="h-4 w-4" />
                    Meta
                  </button>
                  <button
                    onClick={() => {
                      // Delete the legacy skill completely
                      const skillToDelete = legacySkillMenuOpen;
                      console.log('[DeleteSkill] Deleting skill:', skillToDelete);
                      console.log('[DeleteSkill] Current legacySkills:', legacySkills);
                      console.log('[DeleteSkill] Is skill in legacySkills?', skillToDelete in legacySkills);
                      
                      if (!skillToDelete) {
                        console.error('[DeleteSkill] No skill selected to delete');
                        return;
                      }
                      
                      // Remove associations first
                      setLegacySkillAssociations(prev => {
                        const updated = { ...prev };
                        if (skillToDelete in updated) {
                          delete updated[skillToDelete];
                          console.log('[DeleteSkill] Removed associations for:', skillToDelete);
                        }
                        localStorage.setItem("legacySkillAssociations", JSON.stringify(updated));
                        return updated;
                      });
                      
                      // Then remove the skill itself from legacySkills
                      // Even if it's not explicitly in legacySkills, we need to record its deletion
                      setLegacySkills(prev => {
                        const updated = { ...prev };
                        // Always remove it, even if it wasn't explicitly stored
                        delete updated[skillToDelete];
                        console.log('[DeleteSkill] After delete from legacySkills:', updated);
                        localStorage.setItem("skillsProgress", JSON.stringify(updated));
                        return updated;
                      });
                      
                      // Also update SKILLS_LIST if this is a legacy skill we want to hide
                      console.log('[DeleteSkill] Skill deleted successfully');
                      setLegacySkillMenuOpen(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-red-900/20 hover:text-red-300 transition-colors flex items-center gap-2 whitespace-nowrap border-t border-zinc-700"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Skill
                  </button>
                </>
              )}
              {globalSkillMenuOpen && (
                <>
                  <button
                    onClick={() => {
                      const skill = globalSkills.find(s => s.id === globalSkillMenuOpen);
                      if (skill) {
                        console.log('[SkillsSection] Opening change area dialog for global skill:', skill.name);
                        setSelectedLegacySkill(skill.name);
                        setSelectedAreaIds(skill.areaId ? [skill.areaId] : []);
                        setSelectedProjectIds(skill.projectId ? [skill.projectId] : []);
                        setIsEditingGlobalSkill(true);
                        setGlobalSkillMenuOpen(null);
                        setLegacySkillDialogOpen(true);
                      }
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    <FolderOpen className="h-4 w-4" />
                    Change Area/Quest
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      const skill = globalSkills.find(s => s.id === globalSkillMenuOpen);
                      if (skill) {
                        console.log('[MetaButton] Opening meta for global skill:', skill.name);
                        setSelectedSkillForMeta({ id: skill.id, name: skill.name });
                        setGoalXpValue(String(skill.goalXp || ""));
                        setMetaModalOpen(true);
                      }
                      setGlobalSkillMenuOpen(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-blue-400 hover:bg-blue-900/20 hover:text-blue-300 transition-colors flex items-center gap-2 whitespace-nowrap border-t border-zinc-700"
                  >
                    <Target className="h-4 w-4" />
                    Meta
                  </button>
                  <button
                    onClick={async () => {
                      // Find the skill in globalSkills and delete it
                      const skill = globalSkills.find(s => s.id === globalSkillMenuOpen);
                      if (skill) {
                        console.log('[SkillsSection] Deleting global skill:', skill.name, skill.id);
                        await deleteGlobalSkill(skill.id);
                        await refetchGlobalSkills();
                      }
                      setGlobalSkillMenuOpen(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-red-900/20 hover:text-red-300 transition-colors flex items-center gap-2 whitespace-nowrap border-t border-zinc-700"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Skill
                  </button>
                </>
              )}
              {subskillMenuOpen && (
                <>
                  <button
                    onClick={() => {
                      const skill = globalSkills.find(s => s.id === subskillMenuOpen);
                      if (skill) {
                        console.log('[SkillsSection] Opening change area dialog for subskill:', skill.name);
                        setSelectedLegacySkill(skill.name);
                        setSelectedAreaIds(skill.areaId ? [skill.areaId] : []);
                        setSelectedProjectIds(skill.projectId ? [skill.projectId] : []);
                        setIsEditingGlobalSkill(true);
                        setSubskillMenuOpen(null);
                        setLegacySkillDialogOpen(true);
                      }
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    <FolderOpen className="h-4 w-4" />
                    Change Area/Quest
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      const skill = globalSkills.find(s => s.id === subskillMenuOpen);
                      if (skill) {
                        console.log('[MetaButton] Opening meta for subskill:', skill.name);
                        setSelectedSkillForMeta({ id: skill.id, name: skill.name });
                        setGoalXpValue(String(skill.goalXp || ""));
                        setMetaModalOpen(true);
                      }
                      setSubskillMenuOpen(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-blue-400 hover:bg-blue-900/20 hover:text-blue-300 transition-colors flex items-center gap-2 whitespace-nowrap border-t border-zinc-700"
                  >
                    <Target className="h-4 w-4" />
                    Meta
                  </button>
                  <button
                    onClick={async () => {
                      // Find the skill in globalSkills and delete it
                      const skill = globalSkills.find(s => s.id === subskillMenuOpen);
                      if (skill) {
                        console.log('[SkillsSection] Deleting subskill:', skill.name, skill.id);
                        await deleteGlobalSkill(skill.id);
                        await refetchGlobalSkills();
                      }
                      setSubskillMenuOpen(null);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-red-900/20 hover:text-red-300 transition-colors flex items-center gap-2 whitespace-nowrap border-t border-zinc-700"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Skill
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* Long-term Completed Skills Modal */}
      <Dialog open={longTermModalOpen} onOpenChange={setLongTermModalOpen}>
        <DialogContent className="bg-zinc-900 border-zinc-700 max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogTitle className="text-zinc-100 flex items-center gap-2">
            <Star className="h-5 w-5 text-amber-400" />
            Completed Skills - Long-term Goals
          </DialogTitle>
          <div className="space-y-4 mt-4">
            {(() => {
              // Global skills
              const completed = globalSkills.filter(s => s.completed);
              const groupedByParent = completed.reduce((acc, skill) => {
                if (skill.parentSkillId) {
                  const parentId = skill.parentSkillId;
                  if (!acc[parentId]) acc[parentId] = [];
                  acc[parentId].push(skill);
                } else {
                  if (!acc['_parent']) acc['_parent'] = [];
                  acc['_parent'].push(skill);
                }
                return acc;
              }, {} as Record<string, GlobalSkill[]>);

              // Legacy skills
              const completedLegacySkills = Object.entries(legacySkills)
                .filter(([name, skill]) => skill.completed)
                .map(([name, skill]) => ({
                  isLegacy: true,
                  ...skill
                }));

              return (
                <>
                  {/* Global Skills Section */}
                  {Object.entries(groupedByParent).length > 0 && (
                    <div>
                      <p className="text-xs text-zinc-400 font-semibold mb-3 uppercase tracking-wide">Global Skills</p>
                      {Object.entries(groupedByParent).map(([parentId, skills]) => (
                        <div key={parentId} className="border-l-2 border-amber-500/50 pl-3 mb-3">
                          {parentId !== '_parent' && (
                            <p className="text-xs text-amber-500 font-semibold mb-2">
                              Parent: {globalSkills.find(s => s.id === parentId)?.name || parentId}
                            </p>
                          )}
                          <div className="space-y-2">
                            {skills.map(skill => (
                              (() => {
                                const visibleSkillLevel = getVisibleSkillLevel(skill);
                                return (
                              <div key={skill.id} className="bg-zinc-800/50 rounded p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-sm text-zinc-100 font-medium">{skill.name}</span>
                                  <span className="text-xs text-amber-400">
                                    Lv.{visibleSkillLevel} • {skill.currentXp} XP
                                    {skill.goalXp > 0 && <span> / {skill.goalXp} goal</span>}
                                  </span>
                                </div>
                                <p className="text-xs text-zinc-400 mt-1">
                                  Completed: {skill.completedAt ? formatCompletedDate(skill.completedAt) : 'Unknown date'}
                                </p>
                              </div>
                                );
                              })()
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Legacy Skills Section */}
                  {completedLegacySkills.length > 0 && (
                    <div className="pt-3 border-t border-zinc-700/50">
                      <p className="text-xs text-zinc-400 font-semibold mb-3 uppercase tracking-wide">Legacy Skills</p>
                      <div className="space-y-2">
                        {completedLegacySkills.map((skill: any) => (
                          <div key={skill.name} className="bg-zinc-800/50 rounded p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-sm text-zinc-100 font-medium">{skill.name}</span>
                              <span className="text-xs text-amber-400">
                                Lv.{skill.level} • {skill.currentXp} XP
                                {skill.goalXp > 0 && <span> / {skill.goalXp} goal</span>}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-400 mt-1">
                              Completed: {skill.completedAt ? formatCompletedDate(skill.completedAt) : 'Unknown date'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {Object.entries(groupedByParent).length === 0 && completedLegacySkills.length === 0 && (
                    <p className="text-sm text-zinc-500 py-4">No completed skills yet</p>
                  )}
                </>
              );
            })()}
          </div>
        </DialogContent>
      </Dialog>

      {/* Meta Modal - Set Goal XP */}
      <Dialog open={metaModalOpen} onOpenChange={setMetaModalOpen}>
        <DialogContent className="bg-zinc-900 border-zinc-700">
          <DialogTitle className="text-zinc-100 flex items-center gap-2">
            <Target className="h-5 w-5 text-blue-400" />
            Set Goal XP
          </DialogTitle>
          {selectedSkillForMeta && (
            <div className="space-y-4 mt-4">
              <div>
                <p className="text-sm text-zinc-300 mb-2">Skill: <strong>{selectedSkillForMeta.name}</strong></p>
              </div>
              <div>
                <label className="text-sm text-zinc-300 mb-2 block">Goal XP</label>
                <input
                  type="number"
                  value={goalXpValue}
                  onChange={(e) => setGoalXpValue(e.target.value)}
                  placeholder="Enter goal XP"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={async () => {
                    if (!selectedSkillForMeta) return;
                    try {
                      const response = await fetch(`/api/global-skills/${selectedSkillForMeta.id}/goal-xp`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ goalXp: parseInt(goalXpValue) || 0 })
                      });
                      if (response.ok) {
                        console.log('[MetaModal] Goal XP saved successfully');
                        setMetaModalOpen(false);
                        setSelectedSkillForMeta(null);
                        setGoalXpValue("");
                        await refetchGlobalSkills();
                      } else {
                        console.error('[MetaModal] Failed to save goal XP:', response.statusText);
                      }
                    } catch (error) {
                      console.error('[MetaModal] Error saving goal XP:', error);
                    }
                  }}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 rounded transition-colors"
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    setMetaModalOpen(false);
                    setSelectedSkillForMeta(null);
                    setGoalXpValue("");
                  }}
                  className="flex-1 bg-zinc-700 hover:bg-zinc-600 text-zinc-100 font-medium py-2 rounded transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QuestionsTrackerModalWrapper({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="questions-tracker-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => onOpenChange(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="overflow-hidden rounded-3xl border border-border/50 bg-background max-w-2xl w-full h-[85dvh] max-h-[85dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-1 min-h-0 flex flex-col">
              <QuestionsTracker />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function FinancialGoalsModalWrapper({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="financial-goals-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => onOpenChange(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="overflow-hidden rounded-3xl border border-border/50 bg-background max-w-2xl w-full h-[85dvh] max-h-[85dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-1 min-h-0 flex flex-col">
              <FinancialGoals />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BookTrackerModalWrapper({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="book-tracker-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => onOpenChange(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="overflow-hidden rounded-3xl border border-border/50 bg-background max-w-md w-full h-[85dvh] max-h-[85dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-1 min-h-0 flex flex-col">
              <BookTracker />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const HOME_NEEDS_TABS = [
  { key: "necesidades", label: "Necesidades de casa" },
  { key: "inventario", label: "Inventario" },
  { key: "prioridades", label: "Lista de prioridades" },
  { key: "arreglos", label: "Lista de arreglos" },
] as const;

type HomeNeedsTabKey = (typeof HOME_NEEDS_TABS)[number]["key"];

function HomeNeedsModalWrapper({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [activeTab, setActiveTab] = useState<HomeNeedsTabKey>("necesidades");
  // Shared by the Inventario and Lista de prioridades tabs so a reorder or a
  // purchase made in one is immediately reflected in the other.
  const { items: houseItems, setItems: setHouseItems } = useHouseInventoryItems();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="home-needs-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => onOpenChange(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="overflow-hidden rounded-3xl border border-border/50 bg-background max-w-5xl w-full max-h-[90dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-border/50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 overflow-x-auto">
                {HOME_NEEDS_TABS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
                      activeTab === tab.key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[calc(90dvh-64px)] overflow-y-auto overflow-x-hidden p-3 sm:p-4">
              {activeTab === "necesidades" && <NecesidadesCasa />}
              {activeTab === "inventario" && <HouseInventory items={houseItems} setItems={setHouseItems} />}
              {activeTab === "prioridades" && <HousePriorityList items={houseItems} setItems={setHouseItems} />}
              {activeTab === "arreglos" && <HouseRepairsList />}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const CLOTHING_TABS = [
  { key: "inventario", label: "Inventario" },
  { key: "prioridades", label: "Lista de prioridades" },
] as const;

type ClothingTabKey = (typeof CLOTHING_TABS)[number]["key"];

function ClothingInventoryModalWrapper({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [activeTab, setActiveTab] = useState<ClothingTabKey>("inventario");
  // Shared by the Inventario and Lista de prioridades tabs so a reorder or a
  // purchase made in one is immediately reflected in the other.
  const { items: clothingItems, setItems: setClothingItems } = useClothingInventoryItems();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="clothing-inventory-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => onOpenChange(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="overflow-hidden rounded-3xl border border-border/50 bg-background max-w-5xl w-full max-h-[90dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-border/50 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 overflow-x-auto">
                {CLOTHING_TABS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
                      activeTab === tab.key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[calc(90dvh-64px)] overflow-y-auto overflow-x-hidden p-3 sm:p-4">
              {activeTab === "inventario" && <ClothingInventory items={clothingItems} setItems={setClothingItems} />}
              {activeTab === "prioridades" && <ClothingPriorityList items={clothingItems} setItems={setClothingItems} />}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Lista editable de items cortos (estrategias, disparadores...): un campo chico por item,
// con botón para quitarlo y otro para agregar uno nuevo.
function BugListEditor({
  label,
  addLabel,
  placeholder,
  items,
  onChange,
}: {
  label: string;
  addLabel: string;
  placeholder: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  return (
    <div>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="mt-1 space-y-1.5">
        {items.map((item, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <Input
              value={item}
              placeholder={placeholder}
              className="h-8 text-xs"
              autoFocus={idx === items.length - 1 && item === ""}
              onChange={(e) => onChange(items.map((value, i) => (i === idx ? e.target.value : value)))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onChange([...items, ""]);
                }
              }}
            />
            <button
              type="button"
              className="shrink-0 p-1.5 rounded hover:bg-destructive/20"
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              title="Quitar"
            >
              <X className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-border/60 bg-background/50 py-1.5 text-xs text-muted-foreground hover:bg-muted/40 transition-colors"
          onClick={() => onChange([...items, ""])}
        >
          <Plus className="h-3.5 w-3.5" />
          {addLabel}
        </button>
      </div>
    </div>
  );
}

// Barra del error según el modo elegido al crearlo/editarlo: 5 victorias netas, conteo de
// victorias/empates/derrotas, o nada (solo registros escritos).
function BugProgressBar({ bug }: { bug: SourceBug }) {
  const mode = bug.barMode ?? "victorias";
  if (mode === "ninguna") return null;

  if (mode === "ved") {
    const counts = { victoria: 0, empate: 0, derrota: 0 };
    (bug.registros ?? []).forEach((r) => { counts[r.resultado] += 1; });
    const total = counts.victoria + counts.empate + counts.derrota;
    return (
      <div className="mt-2">
        <div className="flex w-full h-2 bg-muted rounded-full overflow-hidden">
          {total > 0 && (
            <>
              <div className="h-full bg-emerald-400" style={{ width: `${(counts.victoria / total) * 100}%` }} />
              <div className="h-full bg-amber-400" style={{ width: `${(counts.empate / total) * 100}%` }} />
              <div className="h-full bg-red-400" style={{ width: `${(counts.derrota / total) * 100}%` }} />
            </>
          )}
        </div>
        <div className="mt-1 flex gap-3 text-[10px] uppercase tracking-wide text-muted-foreground">
          <span className="text-emerald-400">{counts.victoria} V</span>
          <span className="text-amber-400">{counts.empate} E</span>
          <span className="text-red-400">{counts.derrota} D</span>
        </div>
      </div>
    );
  }

  const progressCount = bug.status === "debugueado" ? 5 : Math.min(5, bug.victoryCount ?? 0);
  const progressPercent = Math.max(0, Math.min(100, (progressCount / 5) * 100));
  return (
    <div className="mt-2 w-full h-2 bg-muted rounded-full overflow-hidden">
      <div className="h-full bg-blue-500 rounded-full transition-all duration-300" style={{ width: `${progressPercent}%` }} />
    </div>
  );
}

// Título del error: el nombre (más opaco) -> la acción que lo reemplaza.
function BugTitle({ bug }: { bug: Pick<SourceBug, "nombre" | "accion"> }) {
  const accion = bug.accion?.trim();
  return (
    <>
      <span className="opacity-50 uppercase">{bug.nombre}</span>
      {accion && (
        <>
          <span className="opacity-50 mx-1.5">→</span>
          <span className="uppercase">{accion}</span>
        </>
      )}
    </>
  );
}


function WizardStepDots({ step, total, labels }: { step: number; total: number; labels: string[] }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
        Paso {step + 1} de {total} · {labels[step]}
      </p>
      <div className="flex gap-1">
        {Array.from({ length: total }).map((_, i) => (
          <span key={i} className={`h-1.5 w-4 rounded-full ${i <= step ? "bg-foreground" : "bg-muted"}`} />
        ))}
      </div>
    </div>
  );
}

// Línea vertical de reflexiones del error: un nodo por reflexión (sueltas + las de los
// registros, por fecha) y al final un nodo "+" para agregar una nueva.
function BugReflexionesTimeline({
  bug,
  onAdd,
  isSaving,
}: {
  bug: SourceBug;
  onAdd: (texto: string) => Promise<unknown>;
  isSaving: boolean;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const items = React.useMemo(() => {
    const sueltas = (bug.reflexiones ?? []).map((r) => ({ id: r.id, texto: r.texto, fecha: r.fecha, deRegistro: false }));
    const deRegistros = (bug.registros ?? [])
      .filter((r) => r.reflexion?.trim())
      .map((r) => ({ id: r.id, texto: r.reflexion!.trim(), fecha: r.fecha, deRegistro: true }));
    return [...sueltas, ...deRegistros].sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""));
  }, [bug.reflexiones, bug.registros]);

  const save = async () => {
    if (!draft.trim()) return;
    await onAdd(draft.trim());
    setDraft("");
    setIsAdding(false);
  };

  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">Reflexiones</p>
      <div className="relative pl-6">
        <span className="absolute left-[7px] top-1 bottom-3 w-px bg-border" />
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="relative min-w-0">
              <span className="absolute -left-6 top-1 h-3.5 w-3.5 rounded-full border-2 border-foreground/70 bg-background" />
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {item.fecha || "Sin fecha"}{item.deRegistro ? " · registro" : ""}
              </p>
              <p className="text-xs break-words whitespace-pre-wrap">{item.texto}</p>
            </div>
          ))}
          <div className="relative min-w-0">
            <button
              type="button"
              className="absolute -left-[26px] top-0 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              onClick={() => setIsAdding((prev) => !prev)}
              title="Agregar reflexión"
              data-testid="all-bugs-add-reflexion"
            >
              <Plus className="h-3 w-3" />
            </button>
            {isAdding ? (
              <div className="space-y-2">
                <Textarea
                  rows={2}
                  autoFocus
                  placeholder="Nueva reflexión"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="text-xs"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setIsAdding(false); setDraft(""); }}>
                    Cancelar
                  </Button>
                  <Button type="button" size="sm" className="h-7 text-xs" disabled={!draft.trim() || isSaving} onClick={save}>
                    {isSaving ? "Guardando..." : "Agregar"}
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground pt-0.5">{items.length === 0 ? "Sin reflexiones todavía" : " "}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// kind "acierto": la misma lista que los errores (registros, barra, reflexiones), para los
// aciertos (source_bugs con kind = "acierto"). Lo único distinto: sin categoría.
function AllAreaBugsModalWrapper({ open, onOpenChange, embedded = false, onlyResolved = false, kind = "error" }: { open: boolean; onOpenChange?: (open: boolean) => void; embedded?: boolean; onlyResolved?: boolean; kind?: "error" | "acierto" }) {
  const { areas, projects, refreshSkillTrees } = useSkillTree();
  const { requestNodeConfirmFeedback } = useNodeConfirmFeedback();
  const isAcierto = kind === "acierto";
  const noun = isAcierto
    ? { one: "acierto", many: "aciertos", One: "Acierto", Many: "Aciertos" }
    : { one: "error", many: "errores", One: "Error", Many: "Errores" };
  // Menú de áreas/quests (igual que Tools): null = todas.
  const [selectedSourceKey, setSelectedSourceKey] = useState<string | null>(null);
  const { showXpPopup, hideXpPopup } = useXpPopup();
  const { addBodyBlock } = useBodyProgress();
  const { showBodyGainPopup, hideBodyGainPopup } = useBodyGainPopup();
  const { showBugProgressPopup } = useBugProgressPopup();
  const { showErrorCelebration } = useErrorCelebration();
  const queryClient = useQueryClient();
  const [selectedBugRef, setSelectedBugRef] = useState<{ areaId: string; bugId: string } | null>(null);
  // Alta de un bug nuevo directo a un área (mismo lugar en el modal y en el Journal).
  const [addBugAreaId, setAddBugAreaId] = useState<string | null>(null);
  const [newBugNombre, setNewBugNombre] = useState("");
  const [newBugAccion, setNewBugAccion] = useState("");
  const [newBugDesc, setNewBugDesc] = useState("");
  // El alta de un error nuevo va en pasos (nombre -> categoría -> barra -> reflexión).
  const [newBugStep, setNewBugStep] = useState(0);
  const [newBugCategoria, setNewBugCategoria] = useState<BugCategoria>("");
  const [newBugBarMode, setNewBugBarMode] = useState<BugBarMode>("victorias");
  const [newBugReflexion, setNewBugReflexion] = useState("");
  // Edición del bug seleccionado (long-press sobre el título en el detalle).
  const [isBugEditOpen, setIsBugEditOpen] = useState(false);
  const [bugEditNombre, setBugEditNombre] = useState("");
  const [bugEditAccion, setBugEditAccion] = useState("");
  const [bugEditDesc, setBugEditDesc] = useState("");
  const [bugEditEstrategias, setBugEditEstrategias] = useState<string[]>([]);
  const [bugEditAparece, setBugEditAparece] = useState<string[]>([]);
  const [bugEditDisparadores, setBugEditDisparadores] = useState<string[]>([]);
  const [bugEditCategoria, setBugEditCategoria] = useState<BugCategoria>("");
  const [bugEditBarMode, setBugEditBarMode] = useState<BugBarMode>("victorias");
  const [bugEditDebugueado, setBugEditDebugueado] = useState(false);
  const [bugEditReflexion, setBugEditReflexion] = useState("");
  const [bugEditError, setBugEditError] = useState<string | null>(null);
  // Bug que se está editando (puede venir del detalle o de un long-press en la lista).
  const [bugEditTargetId, setBugEditTargetId] = useState<string | null>(null);
  const bugTitleLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Long-press sobre un bug en la lista (previsualización) -> menú Editar / Eliminar.
  const [bugCardMenuId, setBugCardMenuId] = useState<string | null>(null);
  const bugCardLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bugCardLongPressCompleted = useRef(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [recordContextMenuId, setRecordContextMenuId] = useState<string | null>(null);
  const [isRecordFormOpen, setIsRecordFormOpen] = useState(false);
  const recordItemLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [recordFecha, setRecordFecha] = useState(new Date().toISOString().slice(0, 10));
  const [recordSituacion, setRecordSituacion] = useState("");
  const [recordDisparador, setRecordDisparador] = useState("");
  const [recordEstrategia, setRecordEstrategia] = useState("");
  // "select" = elegir de la lista del bug; "new" = tipear uno nuevo (se agrega a la lista del bug).
  const [recordDisparadorMode, setRecordDisparadorMode] = useState<"select" | "new">("select");
  const [recordEstrategiaMode, setRecordEstrategiaMode] = useState<"select" | "new">("select");
  const [recordSkillIds, setRecordSkillIds] = useState<string[]>([]);
  const [recordBodyLinks, setRecordBodyLinks] = useState<BodyLink[]>([]);
  const [recordResultado, setRecordResultado] = useState<"victoria" | "empate" | "derrota">("victoria");
  const [recordReflexion, setRecordReflexion] = useState("");
  const [recordAprendizaje, setRecordAprendizaje] = useState("");
  const [recordAprendizajeDetalle, setRecordAprendizajeDetalle] = useState("");
  const [recordMarcarDebugueado, setRecordMarcarDebugueado] = useState(false);
  // El formulario de registro va en pasos, igual que el alta de un error.
  const [recordStep, setRecordStep] = useState(0);
  // Acordeones de área abiertos por default: se guardan los que el usuario cerró.
  const [collapsedAreaIds, setCollapsedAreaIds] = useState<Set<string>>(() => new Set());
  const [recordFormError, setRecordFormError] = useState<string | null>(null);

  // Bugs y errores son lo mismo: todo registro de bug hace crecer SIEMPRE la flexibilidad
  // mental (mente/flex), igual que un +10/-10 de un error de nodo. Ese pop-up va PRIMERO; recién
  // cuando termina aparece el de progreso del bug, y después se corre `afterBug` (XP de skills,
  // cuerpo linkeado, etc.).
  const growMentalFlexThenBug = (snapshot: BugProgressSnapshot, afterBug: () => void) => {
    const { before, after } = addBodyBlock("mente", "flex");
    hideXpPopup();
    showBodyGainPopup({ zone: "mente", dimension: "flex", before, after });
    window.setTimeout(() => {
      hideBodyGainPopup();
      showBugProgressPopup(snapshot);
      window.setTimeout(afterBug, BUG_POPUP_VISIBLE_MS);
    }, POPUP_VISIBLE_MS + 250);
  };

  const growLinkedBody = (links: BodyLink[], xpPopupsShown: number) => {
    links.forEach((link, index) => {
      const run = () => {
        const { before, after } = addBodyBlock(link.zone, link.dimension);
        hideXpPopup();
        showBodyGainPopup({ zone: link.zone, dimension: link.dimension, before, after });
      };
      const delay = xpPopupsShown * 1800 + index * 1800;
      if (delay === 0) {
        run();
      } else {
        setTimeout(run, delay);
      }
    });
  };

  // Shows one XP popup per skill linked to a bug record, staggered 1800ms apart so they
  // don't overlap. Returns how many popups were shown, so a following growLinkedBody call
  // can offset itself past them.
  const showBugRecordXpAwards = (awards: BugRecordXpAward[] | undefined, hadImmediateHide: boolean) => {
    if (!awards || awards.length === 0) return 0;
    awards.forEach((award, index) => {
      const areaColor = areas.find((area) => area.id === award.areaId)?.color || "#c85a2a";
      const run = () => {
        if (index === 0 && hadImmediateHide) hideBodyGainPopup();
        showXpPopup({
          skillName: award.skillName,
          areaColor,
          xpBefore: award.xpBefore,
          xpAfter: award.xpAfter,
          xpMax: award.xpMax ?? null,
          level: award.level ?? Math.floor(award.xpBefore / 100) + 1,
          celebrateLevelUp: true,
        });
      };
      const delay = index * 1800;
      if (delay === 0) {
        run();
      } else {
        setTimeout(run, delay);
      }
    });
    return awards.length;
  };

  const orderedAreas = React.useMemo(
    () => [...areas].sort((a, b) => a.name.localeCompare(b.name, "es")),
    [areas],
  );

  // Quests (no las de experiencia), después de las áreas.
  const orderedQuests = React.useMemo(
    () => (Array.isArray(projects) ? projects : [])
      .filter((p) => p.questType !== "experience")
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
    [projects],
  );
  const sources = React.useMemo(
    () => [
      ...orderedAreas.map((a) => ({ type: "area" as const, id: a.id, name: a.name, color: a.color })),
      ...orderedQuests.map((p) => ({ type: "project" as const, id: p.id, name: p.name, color: undefined as string | undefined })),
    ],
    [orderedAreas, orderedQuests],
  );

  const areaIdsQueryKey = sources.map((source) => source.id).join("|");

  // `areaId` es el id del área o de la quest (sourceType dice cuál).
  const { data: areaBugs = [], isLoading, isError } = useQuery<Array<{ areaId: string; areaName: string; sourceType: "area" | "project"; color?: string; bugs: SourceBug[] }>>({
    queryKey: ["all-area-bugs", kind, areaIdsQueryKey],
    enabled: open && sources.length > 0,
    queryFn: async () => {
      const results = await Promise.all(
        sources.map(async (source) => {
          const response = await fetch(`/api/source-bugs/${source.type}/${source.id}?kind=${kind}`);
          if (!response.ok) {
            throw new Error(`Failed to fetch bugs for ${source.type} ${source.id}: ${response.status}`);
          }

          const bugs = await response.json() as SourceBug[];
          return {
            areaId: source.id,
            areaName: source.name,
            sourceType: source.type,
            color: source.color,
            bugs,
          };
        }),
      );

      return results;
    },
  });

  // Grupos visibles. "onlyResolved" (tab Debugueados del Journal) = solo bugs debugueados.
  // El resto (modal desde el menú y tab "Bugs" del Journal) = solo bugs NO debugueados. En el
  // modal se ocultan además las áreas sin bugs; en el Journal (embedded) se listan todas para
  // poder agregar uno nuevo.
  const visibleGroups = React.useMemo(() => {
    const groups = areaBugs.map((g) => ({
      ...g,
      bugs: g.bugs.filter((b) => (onlyResolved ? b.status === "debugueado" : b.status !== "debugueado")),
    }));
    if (onlyResolved || !embedded) {
      return groups.filter((g) => g.bugs.length > 0);
    }
    return groups;
  }, [areaBugs, onlyResolved, embedded]);
  const sourceTabGroups: QuestTabGroup[] = visibleGroups.map((g) => ({ key: g.areaId, name: g.areaName, color: g.color, count: g.bugs.length }));
  const shownGroups = selectedSourceKey ? visibleGroups.filter((g) => g.areaId === selectedSourceKey) : visibleGroups;

  const createBug = useMutation({
    mutationFn: async (data: {
      areaId?: string;
      projectId?: string;
      kind: "error" | "acierto";
      nombre: string;
      accion: string;
      estrategias: string[];
      desc: string;
      categoria: BugCategoria;
      barMode: BugBarMode;
      reflexiones: Array<{ id: string; texto: string; fecha: string }>;
    }) => {
      const res = await fetch("/api/source-bugs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`No se pudo crear el ${noun.one}`);
      return res.json();
    },
    onSuccess: (created: { newStrategies?: string[] }) => {
      queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] });
      // Las estrategias escritas al crear el error/acierto van a la tab Estrategias, con su pop-up.
      queryClient.invalidateQueries({ queryKey: ["/api/journal/strategies"] });
      const newStrategies = created?.newStrategies ?? [];
      if (newStrategies.length > 0) {
        runPopupQueue(newStrategies.map((name) => () => showErrorCelebration({ name, kind: "estrategia" })));
      }
      // El server agregó un nodo SideQuest al área.
      refreshSkillTrees();
      closeNewBugWizard();
    },
  });

  const updateBug = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Pick<SourceBug, "nombre" | "accion" | "desc" | "aparece" | "disparadores" | "estrategias" | "categoria" | "barMode" | "manualDebugueado" | "reflexiones">> }) => {
      const res = await fetch(`/api/source-bugs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || "No se pudo guardar el bug");
      }
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] });
      if (isAcierto) queryClient.invalidateQueries({ queryKey: ["/api/journal/strategies"] });
      setIsBugEditOpen(false);
      setBugEditError(null);
    },
    onError: (error: Error) => {
      setBugEditError(error.message || "No se pudo guardar el bug");
    },
  });

  // "+" de la línea de reflexiones: agrega una reflexión suelta al error.
  const addBugReflexion = useMutation({
    mutationFn: async ({ bug, texto }: { bug: SourceBug; texto: string }) => {
      const res = await fetch(`/api/source-bugs/${bug.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reflexiones: [...(bug.reflexiones ?? []), newReflexion(texto)] }),
      });
      if (!res.ok) throw new Error("No se pudo guardar la reflexión");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] }),
  });

  const deleteBug = useMutation({
    mutationFn: async ({ id }: { id: string; registros: SourceBugRecord[] }) => {
      const res = await fetch(`/api/source-bugs/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("No se pudo eliminar el bug");
    },
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] });
      // Borrar el bug elimina en cascada sus registros; se revierte el cuerpo sumado por cada uno.
      variables.registros.forEach((registro) => {
        (registro.bodyLinks ?? []).forEach((link) => addBodyBlock(link.zone, link.dimension, -1));
      });
      setBugCardMenuId(null);
      if (selectedBugRef?.bugId === variables.id) setSelectedBugRef(null);
    },
  });

  const selectedAreaGroup = selectedBugRef
    ? areaBugs.find((group) => group.areaId === selectedBugRef.areaId)
    : null;
  const selectedBug = selectedAreaGroup
    ? selectedAreaGroup.bugs.find((bug) => bug.id === selectedBugRef?.bugId) ?? null
    : null;

  const { data: selectedAreaSkills = [] } = useQuery<LinkedGlobalSkill[]>({
    queryKey: ["global-skills-by-area-for-bug-record", selectedAreaGroup?.sourceType, selectedAreaGroup?.areaId],
    enabled: open && !!selectedAreaGroup?.areaId,
    queryFn: async () => {
      if (!selectedAreaGroup?.areaId) return [];
      const response = await fetch(`/api/global-skills/${selectedAreaGroup.sourceType === "project" ? "project" : "area"}/${selectedAreaGroup.areaId}`);
      if (!response.ok) {
        throw new Error("No se pudieron cargar los skills del area");
      }
      return response.json();
    },
  });

  const createBugRecord = useMutation({
    mutationFn: async ({
      bugId,
      data,
    }: {
      bugId: string;
      data: {
        fecha: string;
        situacion: string;
        disparador: string;
        estrategia: string;
        skillId?: string | null;
        skillIds?: string[];
        bodyLinks?: BodyLink[];
        resultado: "victoria" | "empate" | "derrota";
        reflexion?: string;
        aprendizaje?: string;
        aprendizajeDetalle?: string;
        marcarDebugueado?: boolean;
      };
    }): Promise<BugRecordCreateResponse> => {
      const res = await fetch(`/api/source-bugs/${bugId}/records`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || "No se pudo crear el registro");
      }
      return res.json();
    },
    onSuccess: async (createdRecord, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] });
      await queryClient.invalidateQueries({ predicate: (query) => (query.queryKey[0] as string)?.startsWith?.("/api/global-skills/") });
      // El server agregó un nodo SideQuest al área y, si hubo, un aprendizaje al Journal.
      refreshSkillTrees();
      if (variables.data.aprendizaje) queryClient.invalidateQueries({ queryKey: ["/api/journal/learnings"] });

      // Orden de los pop-ups: (1) flexibilidad mental, (2) progreso del bug, (3) lo que ya
      // existía (XP de skills, crecimiento de cuerpo linkeado). Cada uno espera a que el
      // anterior termine en vez de solaparse.
      // `onPopupsDone` se llama cuando terminó el último pop-up de la secuencia.
      let onPopupsDone = () => {};
      const runXpAndBodyPopups = () => {
        const xpPopupsShown = showBugRecordXpAwards(createdRecord?.xpAwards, true);
        const bodyLinks = Array.isArray(createdRecord?.bodyLinks) ? createdRecord.bodyLinks : [];
        growLinkedBody(bodyLinks, xpPopupsShown);
        const remaining = xpPopupsShown + bodyLinks.length;
        window.setTimeout(() => onPopupsDone(), remaining > 0 ? remaining * 1800 : 0);
      };
      // Una victoria con estrategia nueva la sumó al Journal: "¡Nueva estrategia!" va justo
      // después del progreso del bug y antes del XP.
      const newStrategy = createdRecord?.newStrategy;
      if (newStrategy) queryClient.invalidateQueries({ queryKey: ["/api/journal/strategies"] });
      const runAfterBug = newStrategy
        ? () => {
            hideXpPopup();
            showErrorCelebration({ name: newStrategy, kind: "estrategia" });
            window.setTimeout(runXpAndBodyPopups, POPUP_VISIBLE_MS + 250);
          }
        : runXpAndBodyPopups;

      const playRecordPopups = () => {
        if (createdRecord?.bugProgress) {
          growMentalFlexThenBug(
            { ...createdRecord.bugProgress, resultado: variables.data.resultado, kind },
            runAfterBug,
          );
        } else {
          runAfterBug();
        }
      };

      // Después de un registro nuevo (error o acierto) se abre el modal de feedback
      // ("¿Qué te dejó…?") de su área/quest -- en lugar del viejo campo "Nuevo aprendizaje".
      // El modal sale primero: los pop-ups del registro arrancan recién cuando se cierra
      // (mientras está abierto, getPopupBusyDelay se mantiene ocupado -- ver holdPopups), y
      // lo cargado en el modal espera a que terminen.
      const recordGroup = areaBugs.find((g) => g.bugs.some((b) => b.id === variables.bugId));
      if (recordGroup) {
        const popupsDone = new Promise<void>((resolve) => { onPopupsDone = resolve; });
        requestNodeConfirmFeedback(
          { scopeType: recordGroup.sourceType, scopeId: recordGroup.areaId },
          popupsDone,
        );
        const startWhenClear = () => {
          const delay = getPopupBusyDelay();
          if (delay > 0) window.setTimeout(startWhenClear, delay + 150);
          else playRecordPopups();
        };
        window.setTimeout(startWhenClear, 150);
      } else {
        playRecordPopups();
      }

      resetRecordForm();
    },
    onError: (error: Error) => {
      setRecordFormError(error.message || "No se pudo crear el registro");
    },
  });

  const updateBugRecord = useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: {
        fecha?: string;
        situacion?: string;
        disparador?: string;
        estrategia?: string;
        skillId?: string | null;
        skillIds?: string[];
        bodyLinks?: BodyLink[];
        resultado?: "victoria" | "empate" | "derrota";
        reflexion?: string;
        aprendizaje?: string;
        aprendizajeDetalle?: string;
        marcarDebugueado?: boolean;
      };
    }): Promise<BugRecordCreateResponse> => {
      const res = await fetch(`/api/source-bug-records/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || "No se pudo actualizar el registro");
      }
      return res.json();
    },
    onSuccess: async (updatedRecord, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] });
      await queryClient.invalidateQueries({ predicate: (query) => (query.queryKey[0] as string)?.startsWith?.("/api/global-skills/") });

      if (updatedRecord?.bugProgress && variables.data.resultado) {
        growMentalFlexThenBug(
          { ...updatedRecord.bugProgress, resultado: variables.data.resultado, kind },
          () => showBugRecordXpAwards(updatedRecord?.xpAwards, false),
        );
      } else {
        showBugRecordXpAwards(updatedRecord?.xpAwards, false);
      }

      if (variables.data.aprendizaje) queryClient.invalidateQueries({ queryKey: ["/api/journal/learnings"] });
      resetRecordForm();
    },
    onError: (error: Error) => {
      setRecordFormError(error.message || "No se pudo actualizar el registro");
    },
  });

  const deleteBugRecord = useMutation({
    mutationFn: async ({ id }: { id: string; bodyLinks: BodyLink[] }) => {
      const res = await fetch(`/api/source-bug-records/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error("No se pudo eliminar el registro");
      }
    },
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] });
      // El registro había sumado un bloque de cuerpo por componente linkeado al crearse;
      // al eliminarlo hay que revertirlo (sin pop-up, es una baja silenciosa).
      if (Array.isArray(variables.bodyLinks) && variables.bodyLinks.length > 0) {
        variables.bodyLinks.forEach((link) => addBodyBlock(link.zone, link.dimension, -1));
      }
      if (editingRecordId) {
        resetRecordForm();
      }
    },
  });

  useEffect(() => {
    if (!open) {
      setSelectedBugRef(null);
      setBugCardMenuId(null);
      setEditingRecordId(null);
      setRecordContextMenuId(null);
      setCollapsedAreaIds(new Set());
      resetRecordForm();
      closeNewBugWizard();
    }
  }, [open]);

  useEffect(() => {
    setEditingRecordId(null);
    setRecordContextMenuId(null);
    setIsRecordFormOpen(false);
    setRecordFormError(null);
    setIsBugEditOpen(false);
    setBugEditError(null);
  }, [selectedBugRef?.areaId, selectedBugRef?.bugId]);

  // Aciertos: mismos estados, con sus propios nombres (Identificado / Reforzando / Consolidado).
  const bugStatusLabel: Record<SourceBug["status"], string> = isAcierto
    ? { identificado: "Identificado", debugueando: "Reforzando", debugueado: "Consolidado" }
    : { identificado: "Identificado", debugueando: "Debugueando", debugueado: "Debugueado" };

  const bugStatusColor: Record<SourceBug["status"], string> = {
    identificado: "bg-red-400",
    debugueando: "bg-amber-400",
    debugueado: "bg-emerald-400",
  };

  const bugResultLabel: Record<SourceBugRecord["resultado"], string> = {
    victoria: "Victoria",
    empate: "Empate",
    derrota: "Derrota",
  };

  const bugResultColor: Record<SourceBugRecord["resultado"], string> = {
    victoria: "text-emerald-400",
    empate: "text-amber-400",
    derrota: "text-red-400",
  };

  const handleCreateRecord = () => {
    if (!selectedBug) return;
    // Solo el resultado es obligatorio (siempre tiene valor); el resto es opcional.
    setRecordFormError(null);

    // Un disparador/estrategia nuevo (tipeado) se agrega a la lista del bug para el próximo registro.
    const newDisparador = recordDisparadorMode === "new" && recordDisparador.trim() && !selectedBug.disparadores.includes(recordDisparador.trim())
      ? recordDisparador.trim() : null;
    const newEstrategia = recordEstrategiaMode === "new" && recordEstrategia.trim() && !selectedBug.estrategias.includes(recordEstrategia.trim())
      ? recordEstrategia.trim() : null;
    if (newDisparador || newEstrategia) {
      fetch(`/api/source-bugs/${selectedBug.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(newDisparador ? { disparadores: [...selectedBug.disparadores, newDisparador] } : {}),
          ...(newEstrategia ? { estrategias: [...selectedBug.estrategias, newEstrategia] } : {}),
        }),
      }).then(() => queryClient.invalidateQueries({ queryKey: ["all-area-bugs"] })).catch(() => {});
    }

    const resultado = recordResultado;
    const shared = {
      fecha: recordFecha,
      situacion: recordSituacion.trim(),
      disparador: recordDisparador.trim(),
      estrategia: recordEstrategia.trim(),
      skillId: recordSkillIds[0] ?? null,
      skillIds: recordSkillIds,
      bodyLinks: recordBodyLinks,
      resultado,
      reflexion: recordReflexion.trim(),
      aprendizaje: recordAprendizaje.trim(),
      aprendizajeDetalle: recordAprendizajeDetalle.trim(),
    };

    if (editingRecordId) {
      updateBugRecord.mutate({
        id: editingRecordId,
        data: { ...shared, marcarDebugueado: recordMarcarDebugueado },
      });
      return;
    }

    createBugRecord.mutate({
      bugId: selectedBug.id,
      data: { ...shared, ...(recordMarcarDebugueado ? { marcarDebugueado: true } : {}) },
    });
  };

  const openEditRecord = (record: SourceBugRecord) => {
    setRecordFormError(null);
    setEditingRecordId(record.id);
    setRecordContextMenuId(null);
    setIsRecordFormOpen(true);
    setRecordFecha(record.fecha);
    setRecordSituacion(record.situacion);
    setRecordDisparador(record.disparador ?? "");
    setRecordEstrategia(record.estrategia);
    setRecordDisparadorMode(record.disparador && !(selectedBug?.disparadores ?? []).includes(record.disparador) ? "new" : "select");
    setRecordEstrategiaMode(record.estrategia && !(selectedBug?.estrategias ?? []).includes(record.estrategia) ? "new" : "select");
    setRecordSkillIds(record.skillIds?.length ? record.skillIds : record.skillId ? [record.skillId] : []);
    setRecordBodyLinks(Array.isArray(record.bodyLinks) ? record.bodyLinks : []);
    setRecordResultado(record.resultado);
    setRecordReflexion(record.reflexion ?? "");
    setRecordAprendizaje(record.aprendizaje ?? "");
    setRecordAprendizajeDetalle("");
    setRecordMarcarDebugueado(selectedBug?.manualDebugueado === 1);
    setRecordStep(0);
  };

  const resetRecordForm = () => {
    setRecordFormError(null);
    setEditingRecordId(null);
    setIsRecordFormOpen(false);
    setRecordFecha(new Date().toISOString().slice(0, 10));
    setRecordSituacion("");
    setRecordDisparador("");
    setRecordEstrategia("");
    setRecordDisparadorMode("select");
    setRecordEstrategiaMode("select");
    setRecordSkillIds([]);
    setRecordBodyLinks([]);
    setRecordResultado("victoria");
    setRecordReflexion("");
    setRecordAprendizaje("");
    setRecordAprendizajeDetalle("");
    setRecordMarcarDebugueado(false);
    setRecordStep(0);
  };

  const openNewRecordForm = () => {
    resetRecordForm();
    setRecordContextMenuId(null);
    setIsRecordFormOpen(true);
  };

  const openNewBugWizard = (areaId: string) => {
    setAddBugAreaId(areaId);
    setNewBugStep(0);
    setNewBugNombre("");
    setNewBugAccion("");
    setNewBugDesc("");
    setNewBugCategoria("");
    setNewBugBarMode("victorias");
    setNewBugReflexion("");
  };

  function closeNewBugWizard() {
    setAddBugAreaId(null);
    setNewBugStep(0);
    setNewBugNombre("");
    setNewBugAccion("");
    setNewBugDesc("");
    setNewBugCategoria("");
    setNewBugBarMode("victorias");
    setNewBugReflexion("");
  }

  const handleCreateBug = () => {
    if (!addBugAreaId || !newBugNombre.trim()) return;
    const targetGroup = areaBugs.find((group) => group.areaId === addBugAreaId);
    createBug.mutate({
      ...(targetGroup?.sourceType === "project" ? { projectId: addBugAreaId } : { areaId: addBugAreaId }),
      kind,
      nombre: newBugNombre.trim(),
      accion: newBugAccion.trim(),
      estrategias: newBugAccion.trim() ? [newBugAccion.trim()] : [],
      desc: newBugDesc.trim(),
      categoria: isAcierto ? "" : newBugCategoria,
      barMode: newBugBarMode,
      reflexiones: newBugReflexion.trim() ? [newReflexion(newBugReflexion.trim())] : [],
    });
  };

  // Pasos del alta: los aciertos no llevan categoría.
  const newBugSteps = isAcierto ? [noun.One, "Barra", "Reflexión"] : [noun.One, "Categoría", "Barra", "Reflexión"];
  const newBugStepName = newBugSteps[newBugStep];

  const startRecordItemLongPress = (recordId: string) => {
    if (recordItemLongPressTimer.current) {
      clearTimeout(recordItemLongPressTimer.current);
    }
    recordItemLongPressTimer.current = setTimeout(() => {
      setRecordContextMenuId((prev) => (prev === recordId ? null : recordId));
    }, 900);
  };

  const endRecordItemLongPress = () => {
    if (recordItemLongPressTimer.current) {
      clearTimeout(recordItemLongPressTimer.current);
      recordItemLongPressTimer.current = null;
    }
  };

  const cleanItems = (items: string[]) =>
    Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));

  const openBugEdit = (bug: SourceBug | null = selectedBug) => {
    if (!bug) return;
    setBugEditTargetId(bug.id);
    setBugEditNombre(bug.nombre);
    setBugEditAccion(bug.accion ?? "");
    setBugEditDesc(bug.desc ?? "");
    setBugEditEstrategias([...(bug.estrategias ?? [])]);
    setBugEditAparece([...(bug.aparece ?? [])]);
    setBugEditDisparadores([...(bug.disparadores ?? [])]);
    setBugEditCategoria(bug.categoria ?? "");
    setBugEditBarMode(bug.barMode ?? "victorias");
    setBugEditDebugueado(bug.manualDebugueado === 1);
    setBugEditReflexion("");
    setBugEditError(null);
    setBugCardMenuId(null);
    setIsBugEditOpen(true);
  };

  const handleSaveBugEdit = () => {
    if (!bugEditTargetId) return;
    const editTarget = areaBugs.flatMap((group) => group.bugs).find((bug) => bug.id === bugEditTargetId);
    if (!bugEditNombre.trim()) {
      setBugEditError("El nombre no puede quedar vacío.");
      return;
    }
    updateBug.mutate({
      id: bugEditTargetId,
      data: {
        nombre: bugEditNombre.trim(),
        accion: bugEditAccion.trim(),
        desc: bugEditDesc.trim(),
        // La estrategia elegida como reemplazo queda siempre en la lista del error.
        estrategias: cleanItems([...bugEditEstrategias, bugEditAccion]),
        aparece: cleanItems(bugEditAparece),
        disparadores: cleanItems(bugEditDisparadores),
        categoria: bugEditCategoria,
        barMode: bugEditBarMode,
        manualDebugueado: bugEditDebugueado ? 1 : 0,
        ...(bugEditReflexion.trim() && editTarget
          ? { reflexiones: [...(editTarget.reflexiones ?? []), newReflexion(bugEditReflexion.trim())] }
          : {}),
      },
    });
  };

  const startBugTitleLongPress = () => {
    if (bugTitleLongPressTimer.current) {
      clearTimeout(bugTitleLongPressTimer.current);
    }
    bugTitleLongPressTimer.current = setTimeout(() => {
      bugTitleLongPressTimer.current = null;
      openBugEdit();
    }, 600);
  };

  const endBugTitleLongPress = () => {
    if (bugTitleLongPressTimer.current) {
      clearTimeout(bugTitleLongPressTimer.current);
      bugTitleLongPressTimer.current = null;
    }
  };

  const startBugCardLongPress = (bugId: string) => {
    bugCardLongPressCompleted.current = false;
    if (bugCardLongPressTimer.current) {
      clearTimeout(bugCardLongPressTimer.current);
    }
    bugCardLongPressTimer.current = setTimeout(() => {
      bugCardLongPressTimer.current = null;
      bugCardLongPressCompleted.current = true;
      setBugCardMenuId((prev) => (prev === bugId ? null : bugId));
    }, 600);
  };

  const endBugCardLongPress = () => {
    if (bugCardLongPressTimer.current) {
      clearTimeout(bugCardLongPressTimer.current);
      bugCardLongPressTimer.current = null;
    }
  };

  const panelBody = (
            <>
              {isLoading ? (
                <div className="text-sm text-muted-foreground">Cargando {noun.many}...</div>
              ) : isError ? (
                <div className="text-sm text-red-500">No se pudieron cargar los {noun.many} de las áreas y quests.</div>
              ) : visibleGroups.length === 0 ? (
                <div className="text-sm text-muted-foreground">{onlyResolved ? (isAcierto ? "Todavía no consolidaste ningún acierto." : `Todavía no debugueaste ningún ${noun.one}.`) : `No hay ${noun.many} registrados en tus áreas y quests.`}</div>
              ) : selectedBug && selectedAreaGroup ? (
                <div className="space-y-4 min-w-0">
                  <div className="flex items-center justify-between gap-3 min-w-0">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 px-2 shrink-0"
                      onClick={() => setSelectedBugRef(null)}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <div className="text-right min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground uppercase tracking-wide truncate">{selectedAreaGroup.areaName}</p>
                      <h4
                        className="text-sm font-semibold uppercase tracking-wide truncate text-foreground cursor-pointer select-none"
                        title="Mantené apretado para editar"
                        onMouseDown={startBugTitleLongPress}
                        onMouseUp={endBugTitleLongPress}
                        onMouseLeave={endBugTitleLongPress}
                        onTouchStart={startBugTitleLongPress}
                        onTouchEnd={endBugTitleLongPress}
                        onTouchMove={endBugTitleLongPress}
                        onContextMenu={(e) => e.preventDefault()}
                        data-testid="all-bugs-bug-title"
                      >
                        <BugTitle bug={selectedBug} />
                      </h4>
                    </div>
                  </div>

                  <section className="rounded-xl border border-border/50 bg-muted/10 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <span className={`h-2 w-2 rounded-full ${bugStatusColor[selectedBug.status]}`} />
                        {bugStatusLabel[selectedBug.status]}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        {selectedBug.categoria && (
                          <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border text-muted-foreground">
                            {BUG_CATEGORIES.find((c) => c.value === selectedBug.categoria)?.label}
                          </span>
                        )}
                        <span className="text-[11px] text-muted-foreground">Registros: {selectedBug.registros?.length ?? 0}</span>
                      </span>
                    </div>

                    <BugProgressBar bug={selectedBug} />

                    <p className="text-sm text-muted-foreground break-words">{selectedBug.desc || "Sin descripcion"}</p>

                    {selectedBug.estrategias.length > 0 && (
                      <div>
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">Estrategias</p>
                        <div className="flex flex-wrap gap-1 min-w-0">
                          {selectedBug.estrategias.map((item, idx) => (
                            <span key={`${selectedBug.id}-es-${idx}`} className="text-xs px-2 py-0.5 rounded border bg-background break-words max-w-full">{item}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {selectedBug.aparece.length > 0 && (
                      <div>
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">Cuando aparece</p>
                        <div className="flex flex-wrap gap-1 min-w-0">
                          {selectedBug.aparece.map((item, idx) => (
                            <span key={`${selectedBug.id}-ap-${idx}`} className="text-xs px-2 py-0.5 rounded border bg-background break-words max-w-full">{item}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {selectedBug.disparadores.length > 0 && (
                      <div>
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">Disparadores</p>
                        <div className="flex flex-wrap gap-1 min-w-0">
                          {selectedBug.disparadores.map((item, idx) => (
                            <span key={`${selectedBug.id}-di-${idx}`} className="text-xs px-2 py-0.5 rounded border bg-background break-words max-w-full">{item}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    <BugReflexionesTimeline
                      bug={selectedBug}
                      isSaving={addBugReflexion.isPending}
                      onAdd={(texto) => addBugReflexion.mutateAsync({ bug: selectedBug, texto })}
                    />
                  </section>

                  <section className="rounded-xl border border-border/50 bg-muted/10 p-4 space-y-3">
                    <h5 className="text-xs font-semibold uppercase tracking-wide text-foreground">Registros</h5>
                    <div
                      className="space-y-2 max-h-[220px] overflow-y-auto pr-1 minimal-scrollbar"
                    >
                      {selectedBug.registros.length === 0 ? (
                        <p className="text-xs text-muted-foreground">Sin registros todavia (tocá + para agregar)</p>
                      ) : (
                        selectedBug.registros.map((registro) => (
                          <article
                            key={registro.id}
                            className="relative rounded-lg border border-border/50 bg-background/60 p-3 min-w-0"
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              startRecordItemLongPress(registro.id);
                            }}
                            onMouseUp={(e) => {
                              e.stopPropagation();
                              endRecordItemLongPress();
                            }}
                            onMouseLeave={endRecordItemLongPress}
                            onTouchStart={(e) => {
                              e.stopPropagation();
                              startRecordItemLongPress(registro.id);
                            }}
                            onTouchEnd={(e) => {
                              e.stopPropagation();
                              endRecordItemLongPress();
                            }}
                          >
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <p className="text-[11px] uppercase tracking-wide text-muted-foreground min-w-0 pr-10 break-words">
                                {registro.fecha || "Fecha no definida"} · <span className={bugResultColor[registro.resultado]}>{bugResultLabel[registro.resultado]}</span>
                              </p>
                            </div>

                            {recordContextMenuId === registro.id && (
                              <div
                                className="absolute right-2 top-2 z-20 flex items-center gap-1 border rounded-md bg-background p-1 shadow"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEditRecord(registro)}
                                  className="p-1 hover:bg-muted rounded"
                                  title="Editar"
                                >
                                  <Pencil className="h-3 w-3 text-muted-foreground" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteBugRecord.mutate({ id: registro.id, bodyLinks: registro.bodyLinks ?? [] })}
                                  className="p-1 hover:bg-destructive/20 rounded"
                                  title="Eliminar"
                                  disabled={deleteBugRecord.isPending}
                                >
                                  <Trash2 className="h-3 w-3 text-destructive" />
                                </button>
                              </div>
                            )}

                            {registro.situacion && (
                              <p className="text-xs mt-1 break-words"><span className="text-muted-foreground">Situacion:</span> {registro.situacion}</p>
                            )}
                            {(registro.skillNames?.length ? registro.skillNames : registro.skillName ? [registro.skillName] : []).length > 0 && (
                              <p className="text-[11px] text-blue-500 mt-0.5 break-words">
                                Skills: {(registro.skillNames?.length ? registro.skillNames : [registro.skillName]).join(", ")}
                              </p>
                            )}
                            {registro.disparador && (
                              <p className="text-xs break-words"><span className="text-muted-foreground">Disparador:</span> {registro.disparador}</p>
                            )}
                            {registro.estrategia && (
                              <p className="text-xs break-words"><span className="text-muted-foreground">Estrategia:</span> {registro.estrategia}</p>
                            )}
                            {registro.reflexion && (
                              <p className="text-xs break-words"><span className="text-muted-foreground">Reflexión:</span> {registro.reflexion}</p>
                            )}
                            {registro.aprendizaje && (
                              <p className="text-xs break-words"><span className="text-muted-foreground">Aprendizaje:</span> {registro.aprendizaje}</p>
                            )}
                          </article>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      className="mt-1 flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-border/60 bg-background/50 py-2 text-xs text-muted-foreground cursor-pointer select-none hover:bg-muted/40 transition-colors"
                      onClick={openNewRecordForm}
                      title="Agregar registro"
                      data-testid="all-bugs-add-record"
                    >
                      <Plus className="h-4 w-4" />
                      Nuevo registro
                    </button>
                  </section>

                  {isRecordFormOpen && createPortal(
                    <div
                      className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-black/70 p-4"
                      onClick={resetRecordForm}
                    >
                    <div
                      className="w-full max-w-lg min-w-0 max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-border/60 bg-background p-5 space-y-3 shadow-2xl"
                      onClick={(e) => e.stopPropagation()}
                    >
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-sm font-semibold uppercase tracking-wide text-foreground">
                        {editingRecordId ? "Editar registro" : "Nuevo registro"}
                      </h5>
                    </div>
                    <WizardStepDots step={recordStep} total={4} labels={["Resultado", "Situación", "Estrategia", "Reflexión"]} />

                    {recordStep === 0 && (
                      <>
                        <div className="grid gap-3 md:grid-cols-2">
                          <div>
                            <Label htmlFor="global-record-fecha" className="text-xs text-muted-foreground">Fecha</Label>
                            <Input
                              id="global-record-fecha"
                              type="date"
                              value={recordFecha}
                              disabled={!recordFecha}
                              onChange={(e) => setRecordFecha(e.target.value)}
                            />
                            <label className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={!recordFecha}
                                onChange={(e) => setRecordFecha(e.target.checked ? "" : new Date().toISOString().slice(0, 10))}
                              />
                              No definida
                            </label>
                          </div>
                          <div>
                            <Label htmlFor="global-record-resultado" className="text-xs text-muted-foreground">Resultado</Label>
                            <select
                              id="global-record-resultado"
                              value={recordResultado}
                              onChange={(e) => setRecordResultado(e.target.value as "victoria" | "empate" | "derrota")}
                              className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                            >
                              <option value="victoria">Victoria</option>
                              <option value="empate">Empate</option>
                              <option value="derrota">Derrota</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground">Estado del {noun.one}</Label>
                          <div className="mt-1 grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              className={`rounded-md border px-3 py-2 text-xs transition-colors ${!recordMarcarDebugueado ? "border-foreground bg-muted/60 text-foreground" : "border-border/60 text-muted-foreground hover:bg-muted/40"}`}
                              onClick={() => setRecordMarcarDebugueado(false)}
                            >
                              {isAcierto ? "Sigue reforzando" : "Sigue debugueando"}
                            </button>
                            <button
                              type="button"
                              className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs transition-colors ${recordMarcarDebugueado ? "border-emerald-400 bg-emerald-400/10 text-emerald-500" : "border-border/60 text-muted-foreground hover:bg-muted/40"}`}
                              onClick={() => setRecordMarcarDebugueado(true)}
                              data-testid="all-bugs-record-debugueado"
                            >
                              <span className="h-2 w-2 rounded-full bg-emerald-400" />
                              {bugStatusLabel.debugueado}
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                    {recordStep === 1 && (
                      <>
                        <div>
                          <Label htmlFor="global-record-situacion" className="text-xs text-muted-foreground">Situacion</Label>
                          <Textarea
                            id="global-record-situacion"
                            rows={3}
                            autoFocus
                            value={recordSituacion}
                            onChange={(e) => setRecordSituacion(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label htmlFor="global-record-disparador" className="text-xs text-muted-foreground">Disparador</Label>
                          <select
                            id="global-record-disparador"
                            value={recordDisparadorMode === "new" ? "__new__" : recordDisparador}
                            onChange={(e) => {
                              if (e.target.value === "__new__") {
                                setRecordDisparadorMode("new");
                                setRecordDisparador("");
                              } else {
                                setRecordDisparadorMode("select");
                                setRecordDisparador(e.target.value);
                              }
                            }}
                            className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                          >
                            <option value="">Sin disparador</option>
                            {(selectedBug?.disparadores ?? []).map((item) => (
                              <option key={item} value={item}>{item}</option>
                            ))}
                            <option value="__new__">＋ nuevo disparador</option>
                          </select>
                          {recordDisparadorMode === "new" && (
                            <Textarea
                              className="mt-2"
                              rows={2}
                              placeholder="Nuevo disparador"
                              value={recordDisparador}
                              onChange={(e) => setRecordDisparador(e.target.value)}
                            />
                          )}
                        </div>
                      </>
                    )}

                    {recordStep === 2 && (
                      <>
                        <div>
                          <Label htmlFor="global-record-estrategia" className="text-xs text-muted-foreground">Estrategia</Label>
                          <select
                            id="global-record-estrategia"
                            value={recordEstrategiaMode === "new" ? "__new__" : recordEstrategia}
                            onChange={(e) => {
                              if (e.target.value === "__new__") {
                                setRecordEstrategiaMode("new");
                                setRecordEstrategia("");
                              } else {
                                setRecordEstrategiaMode("select");
                                setRecordEstrategia(e.target.value);
                              }
                            }}
                            className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                          >
                            <option value="">Sin estrategia</option>
                            {(selectedBug?.estrategias ?? []).map((item) => (
                              <option key={item} value={item}>{item}</option>
                            ))}
                            <option value="__new__">＋ nueva estrategia</option>
                          </select>
                          {recordEstrategiaMode === "new" && (
                            <Textarea
                              className="mt-2"
                              rows={2}
                              placeholder="Nueva estrategia"
                              value={recordEstrategia}
                              onChange={(e) => setRecordEstrategia(e.target.value)}
                            />
                          )}
                        </div>
                        <div>
                          <Label htmlFor="global-record-skill" className="text-xs text-muted-foreground">Skills linkeados</Label>
                          <div className="mt-1" id="global-record-skill">
                            <SkillLinkPicker skills={selectedAreaSkills} value={recordSkillIds} onChange={setRecordSkillIds} emptyLabel="Sin skills disponibles" areas={areas} currentAreaId={selectedAreaGroup?.areaId ?? null} />
                          </div>
                        </div>
                      </>
                    )}

                    {recordStep === 3 && (
                      <>
                        <div>
                          <Label htmlFor="global-record-reflexion" className="text-xs text-muted-foreground">Reflexión</Label>
                          <Textarea
                            id="global-record-reflexion"
                            rows={3}
                            autoFocus
                            placeholder="¿Qué te deja este registro?"
                            value={recordReflexion}
                            onChange={(e) => setRecordReflexion(e.target.value)}
                          />
                        </div>
                      </>
                    )}

                    {recordFormError && (
                      <p className="text-xs text-red-500">{recordFormError}</p>
                    )}

                    <div className="flex justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => (recordStep === 0 ? resetRecordForm() : setRecordStep((prev) => prev - 1))}
                      >
                        {recordStep === 0 ? "Cancelar" : "Atrás"}
                      </Button>
                      {recordStep < 3 ? (
                        <Button type="button" onClick={() => setRecordStep((prev) => prev + 1)}>
                          Siguiente
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          onClick={handleCreateRecord}
                          disabled={createBugRecord.isPending || updateBugRecord.isPending}
                        >
                          {createBugRecord.isPending || updateBugRecord.isPending
                            ? "Guardando..."
                            : editingRecordId
                              ? "Guardar cambios"
                              : "Agregar registro"}
                        </Button>
                      )}
                    </div>
                    </div>
                    </div>,
                    document.body
                  )}
                </div>
              ) : (
                <div className="space-y-4 min-w-0">
                  <QuestFilterTabs
                    groups={sourceTabGroups}
                    selectedKey={selectedSourceKey}
                    onSelect={setSelectedSourceKey}
                    totalCount={visibleGroups.reduce((sum, g) => sum + g.bugs.length, 0)}
                  />
                  {shownGroups.map((group) => {
                    const isExpanded = !collapsedAreaIds.has(group.areaId);
                    const categoryGroups = BUG_CATEGORIES
                      .map((category) => ({
                        ...category,
                        bugs: group.bugs.filter((bug) => (bug.categoria ?? "") === category.value),
                      }))
                      .filter((category) => category.bugs.length > 0);
                    return (
                    <section key={group.areaId} className="rounded-xl border border-border/50 bg-muted/10 min-w-0 overflow-hidden">
                      <button
                        type="button"
                        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left border-b border-border/40"
                        onClick={() => setCollapsedAreaIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(group.areaId)) next.delete(group.areaId);
                          else next.add(group.areaId);
                          return next;
                        })}
                      >
                        <h4 className="text-sm font-medium text-foreground min-w-0 truncate pr-2">{group.areaName}</h4>
                        <span className="inline-flex items-center gap-2 shrink-0">
                          <span className="text-xs text-muted-foreground">{group.bugs.length} {group.bugs.length === 1 ? noun.one : noun.many}</span>
                          <ChevronDown
                            className={`h-4 w-4 text-muted-foreground transition-transform ${isExpanded ? "rotate-180" : ""}`}
                          />
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="p-3 grid gap-3">
                          {categoryGroups.map((category) => (
                            <div key={category.value || "sin-categoria"} className="grid gap-2 min-w-0">
                              {category.value !== "" && (
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  {category.label} · {category.bugs.length}
                                </p>
                              )}
                          {category.bugs.map((bug) => (
                            <article
                              key={bug.id}
                              className="relative rounded-lg border border-border/50 bg-background/60 p-3 cursor-pointer select-none hover:bg-background min-w-0"
                              onMouseDown={() => startBugCardLongPress(bug.id)}
                              onMouseUp={endBugCardLongPress}
                              onMouseLeave={endBugCardLongPress}
                              onTouchStart={() => startBugCardLongPress(bug.id)}
                              onTouchEnd={endBugCardLongPress}
                              onTouchMove={endBugCardLongPress}
                              onContextMenu={(e) => e.preventDefault()}
                              onClick={() => {
                                if (bugCardLongPressCompleted.current) {
                                  bugCardLongPressCompleted.current = false;
                                  return;
                                }
                                if (bugCardMenuId) {
                                  setBugCardMenuId(null);
                                  return;
                                }
                                setSelectedBugRef({ areaId: group.areaId, bugId: bug.id });
                              }}
                            >
                              {bugCardMenuId === bug.id && (
                                <div
                                  className="absolute right-2 top-2 z-20 flex items-center gap-1 border rounded-md bg-background p-1 shadow"
                                  onClick={(e) => e.stopPropagation()}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onTouchStart={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => openBugEdit(bug)}
                                    className="p-1 hover:bg-muted rounded"
                                    title="Editar"
                                  >
                                    <Pencil className="h-3 w-3 text-muted-foreground" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (window.confirm(`¿Eliminar el ${noun.one} "${bug.nombre}" y todos sus registros?`)) {
                                        deleteBug.mutate({ id: bug.id, registros: bug.registros ?? [] });
                                      }
                                    }}
                                    className="p-1 hover:bg-destructive/20 rounded"
                                    title="Eliminar"
                                    disabled={deleteBug.isPending}
                                  >
                                    <Trash2 className="h-3 w-3 text-destructive" />
                                  </button>
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-2 min-w-0">
                                <p className="text-xs font-medium uppercase tracking-wide text-foreground truncate min-w-0 flex-1"><BugTitle bug={bug} /></p>
                                <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground shrink-0">
                                  <span className={`h-2 w-2 rounded-full ${bugStatusColor[bug.status]}`} />
                                  {bugStatusLabel[bug.status]}
                                </span>
                              </div>
                              <BugProgressBar bug={bug} />
                            </article>
                          ))}
                            </div>
                          ))}

                          {!onlyResolved && (
                            <button
                              type="button"
                              className="flex w-full items-center justify-center rounded-lg border border-dashed border-border/60 bg-background/40 py-2 text-xs text-muted-foreground hover:bg-muted/40 transition-colors"
                              onClick={() => openNewBugWizard(group.areaId)}
                              data-testid="all-bugs-add-bug"
                            >
                              <Plus className="h-3.5 w-3.5 mr-1" /> Nuevo {noun.one}
                            </button>
                          )}
                        </div>
                      )}
                    </section>
                    );
                  })}
                </div>
              )}
              {addBugAreaId && createPortal(
                <div
                  className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-black/70 p-4"
                  onClick={closeNewBugWizard}
                >
                  <div
                    className="w-full max-w-lg min-w-0 max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-border/60 bg-background p-5 space-y-3 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <h5 className="text-sm font-semibold uppercase tracking-wide text-foreground">Nuevo {noun.one}</h5>
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground truncate">
                        {areaBugs.find((group) => group.areaId === addBugAreaId)?.areaName}
                      </span>
                    </div>
                    <WizardStepDots step={newBugStep} total={newBugSteps.length} labels={newBugSteps} />

                    {newBugStep === 0 && (
                      <>
                        <BugNombreAccionInputs
                          idPrefix="new-bug"
                          nombre={newBugNombre}
                          accion={newBugAccion}
                          onNombreChange={setNewBugNombre}
                          onAccionChange={setNewBugAccion}
                          estrategias={[]}
                          autoFocus
                          nameLabel={noun.One}
                        />
                        <div>
                          <Label htmlFor="new-bug-desc" className="text-xs text-muted-foreground">Descripción</Label>
                          <Textarea
                            id="new-bug-desc"
                            placeholder={isAcierto ? "¿Qué hiciste bien y por qué?" : "¿Cuál fue el error y por qué?"}
                            rows={3}
                            value={newBugDesc}
                            onChange={(e) => setNewBugDesc(e.target.value)}
                          />
                        </div>
                      </>
                    )}

                    {newBugStepName === "Categoría" && (
                      <BugCategoriaPicker value={newBugCategoria} onChange={setNewBugCategoria} />
                    )}

                    {newBugStepName === "Barra" && (
                      <BugBarModePicker value={newBugBarMode} onChange={setNewBugBarMode} />
                    )}

                    {newBugStepName === "Reflexión" && (
                      <div>
                        <Label htmlFor="new-bug-reflexion" className="text-xs text-muted-foreground">Reflexión (opcional)</Label>
                        <Textarea
                          id="new-bug-reflexion"
                          rows={3}
                          autoFocus
                          placeholder={`¿Qué ves en este ${noun.one}?`}
                          value={newBugReflexion}
                          onChange={(e) => setNewBugReflexion(e.target.value)}
                        />
                      </div>
                    )}

                    {createBug.isError && (
                      <p className="text-xs text-red-500">No se pudo crear el {noun.one}.</p>
                    )}

                    <div className="flex justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => (newBugStep === 0 ? closeNewBugWizard() : setNewBugStep((prev) => prev - 1))}
                      >
                        {newBugStep === 0 ? "Cancelar" : "Atrás"}
                      </Button>
                      {newBugStep < newBugSteps.length - 1 ? (
                        <Button
                          type="button"
                          disabled={newBugStep === 0 && !newBugNombre.trim()}
                          onClick={() => setNewBugStep((prev) => prev + 1)}
                        >
                          Siguiente
                        </Button>
                      ) : (
                        <Button type="button" disabled={!newBugNombre.trim() || createBug.isPending} onClick={handleCreateBug}>
                          {createBug.isPending ? "Creando..." : `Crear ${noun.one}`}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>,
                document.body
              )}
              {isBugEditOpen && createPortal(
                <div
                  className="fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-black/70 p-4"
                  onClick={() => setIsBugEditOpen(false)}
                >
                  <div
                    className="w-full max-w-lg min-w-0 max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-border/60 bg-background p-5 space-y-3 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <h5 className="text-sm font-semibold uppercase tracking-wide text-foreground">Editar {noun.one}</h5>
                    <BugNombreAccionInputs
                      nameLabel={noun.One}
                      idPrefix="global-bug"
                      nombre={bugEditNombre}
                      accion={bugEditAccion}
                      onNombreChange={setBugEditNombre}
                      onAccionChange={setBugEditAccion}
                      estrategias={bugEditEstrategias}
                    />
                    <div>
                      <Label htmlFor="global-bug-desc" className="text-xs text-muted-foreground">Descripción</Label>
                      <Textarea
                        id="global-bug-desc"
                        rows={3}
                        placeholder={isAcierto ? "¿Qué hiciste bien y por qué?" : "¿Cuál fue el error y por qué?"}
                        value={bugEditDesc}
                        onChange={(e) => setBugEditDesc(e.target.value)}
                      />
                    </div>
                    {!isAcierto && <BugCategoriaPicker value={bugEditCategoria} onChange={setBugEditCategoria} />}
                    <BugBarModePicker value={bugEditBarMode} onChange={setBugEditBarMode} />
                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={bugEditDebugueado}
                        onChange={(e) => setBugEditDebugueado(e.target.checked)}
                      />
                      {isAcierto ? "Marcar como consolidado" : "Marcar como debugueado"}
                    </label>
                    <div>
                      <Label htmlFor="global-bug-reflexion" className="text-xs text-muted-foreground">Nueva reflexión</Label>
                      <Textarea
                        id="global-bug-reflexion"
                        rows={2}
                        placeholder="Se suma a la línea de reflexiones"
                        value={bugEditReflexion}
                        onChange={(e) => setBugEditReflexion(e.target.value)}
                      />
                    </div>
                    <BugListEditor
                      label="Estrategias"
                      addLabel="Agregar estrategia"
                      placeholder="Estrategia"
                      items={bugEditEstrategias}
                      onChange={setBugEditEstrategias}
                    />
                    <BugListEditor
                      label="Cuándo aparece"
                      addLabel="Agregar situación"
                      placeholder="Cuándo aparece"
                      items={bugEditAparece}
                      onChange={setBugEditAparece}
                    />
                    <BugListEditor
                      label="Disparadores"
                      addLabel="Agregar disparador"
                      placeholder="Disparador"
                      items={bugEditDisparadores}
                      onChange={setBugEditDisparadores}
                    />

                    {bugEditError && (
                      <p className="text-xs text-red-500">{bugEditError}</p>
                    )}

                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="outline" onClick={() => setIsBugEditOpen(false)}>
                        Cancelar
                      </Button>
                      <Button type="button" onClick={handleSaveBugEdit} disabled={updateBug.isPending}>
                        {updateBug.isPending ? "Guardando..." : "Guardar cambios"}
                      </Button>
                    </div>
                  </div>
                </div>,
                document.body
              )}
            </>
  );

  if (embedded) {
    return <div className="min-w-0">{panelBody}</div>;
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="all-area-bugs-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => onOpenChange?.(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="overflow-hidden rounded-3xl border border-border/50 bg-background max-w-4xl w-full max-h-[85dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-foreground">{noun.Many}</h3>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden max-h-[calc(85dvh-70px)] minimal-scrollbar">
              {panelBody}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function QuestDiary() {
  const { isDiaryOpen, closeDiary } = useDiary();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { areas, projects, addSkillInPlaceOfAvailable, addSkillInFirstUnnamed } = useSkillTree();
  const [selectedPowerId, setSelectedPowerId] = useState<string | null>(null);

  // Maps each skill (quest node) to the area or project ("quest") it belongs to, so
  // Discoveries/Tools entries -- tagged with the skillId of the node they were created
  // from -- can be grouped into per-quest tabs.
  const skillQuestMap: SkillQuestMap = React.useMemo(() => {
    const map: SkillQuestMap = new Map();
    areas.forEach((area) => {
      const info = { key: `area-${area.id}`, name: area.name, color: area.color };
      map.set(info.key, info);
      area.skills.forEach((skill) => {
        map.set(skill.id, info);
      });
    });
    projects.forEach((project) => {
      const info = { key: `project-${project.id}`, name: project.name };
      map.set(info.key, info);
      project.skills.forEach((skill) => {
        map.set(skill.id, info);
      });
    });
    return map;
  }, [areas, projects]);

  // Listen for XP updates and refresh skills section via localStorage event
  useEffect(() => {
    const handleSkillXpAdded = () => {
      console.log('[QuestDiary] === skillXpAdded event RECEIVED - refreshing skills ===');
      
      // Read updated skills from localStorage
      const stored = localStorage.getItem("skillsProgress");
      if (stored) {
        try {
          console.log('[QuestDiary] Updated skills from localStorage:', stored);
        } catch (error) {
          console.error('[QuestDiary] Error reading updated skills:', error);
        }
      }
    };

    console.log('[QuestDiary] === useEffect: Attaching global skillXpAdded listener ===');
    window.addEventListener('skillXpAdded', handleSkillXpAdded);
    
    return () => {
      console.log('[QuestDiary] === QuestDiary cleanup: Detaching global listener ===');
      window.removeEventListener('skillXpAdded', handleSkillXpAdded);
    };
  }, []);

  const { data: characters = [], isLoading: loadingCharacters } = useQuery<JournalCharacter[]>({
    queryKey: ["/api/journal/characters"],
    enabled: isDiaryOpen,
  });

  const { data: places = [], isLoading: loadingPlaces } = useQuery<JournalPlace[]>({
    queryKey: ["/api/journal/places"],
    enabled: isDiaryOpen,
  });

  const { data: shadows = [], isLoading: loadingShadows } = useQuery<JournalShadow[]>({
    queryKey: ["/api/journal/shadows"],
    enabled: isDiaryOpen,
  });

  const { data: learnings = [], isLoading: loadingLearnings } = useQuery<JournalLearning[]>({
    queryKey: ["/api/journal/learnings"],
    enabled: isDiaryOpen,
  });

  const { data: tools = [], isLoading: loadingTools } = useQuery<JournalTool[]>({
    queryKey: ["/api/journal/tools"],
    enabled: isDiaryOpen,
  });

  const { data: discoveries = [], isLoading: loadingDiscoveries } = useQuery<JournalDiscovery[]>({
    queryKey: ["/api/journal/discoveries"],
    enabled: isDiaryOpen,
  });

  const { data: strategies = [], isLoading: loadingStrategies } = useQuery<JournalStrategy[]>({
    queryKey: ["/api/journal/strategies"],
    enabled: isDiaryOpen,
  });

  const { data: journalQuestions = [], isLoading: loadingJournalQuestions } = useQuery<JournalQuestionEntry[]>({
    queryKey: ["/api/journal/questions"],
    enabled: isDiaryOpen,
    // Al abrir el Journal se vuelve a pedir: una pregunta pasada a nodo Reflexión reaparece
    // cuando ese nodo se completa en el árbol.
    staleTime: 0,
  });

  // Pregunta -> nodo Reflexión: el título va como nombre del nodo (recortado al límite de
  // palabras; si se recorta, el título completo encabeza el Planteo) y la descripción como Planteo.
  const addQuestionAsReflectionNode = async (question: JournalQuestionEntry, scope: ReflectionNodeScope) => {
    // En el árbol el nombre va con solo la primera letra en mayúscula (en el Journal las
    // preguntas que vienen de un nodo se guardan todo en mayúsculas).
    const lower = question.title.trim().toLocaleLowerCase("es");
    const fullTitle = lower.charAt(0).toLocaleUpperCase("es") + lower.slice(1);
    const title = clampToWordLimit(fullTitle, getNodeTitleWordLimit());
    const sentence = (question.sentence || "").trim();
    const reflectionPrompt = title === fullTitle ? sentence : [fullTitle, sentence].filter(Boolean).join("\n\n");
    const fields = { isReflection: 1 as const, reflectionPrompt };
    const node = scope.placement === "unnamed"
      ? await addSkillInFirstUnnamed(scope.kind, scope.id, title, fields)
      : await addSkillInPlaceOfAvailable(scope.kind, scope.id, title, fields, { fillUnnamed: false });
    if (!node) return false;
    await fetch(`/api/journal/questions/${question.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reflectionSkillId: node.id }),
    });
    queryClient.invalidateQueries({ queryKey: ["/api/journal/questions"] });
    return true;
  };

  const assignQuestionToQuest = async (question: JournalQuestionEntry, scope: QuestScope) => {
    const res = await fetch(`/api/journal/questions/${question.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(scope.kind === "area" ? { areaId: scope.id, projectId: null } : { areaId: null, projectId: scope.id }),
    });
    queryClient.invalidateQueries({ queryKey: ["/api/journal/questions"] });
    return res.ok;
  };

  const { data: thoughts = [], isLoading: loadingThoughts } = useQuery<JournalThought[]>({
    queryKey: ["/api/journal/thoughts"],
    enabled: isDiaryOpen,
  });

  const areaPowerQueries = useQueries({
    queries: areas.map((area) => ({
      queryKey: [`/api/source-powers/area/${area.id}`],
      queryFn: async () => {
        const res = await fetch(`/api/source-powers/area/${area.id}`);
        if (!res.ok) throw new Error("Failed to fetch powers");
        return res.json() as Promise<Array<{ id: string; name: string; description: string; isUnlocked: 0 | 1 | 2 }>>;
      },
      enabled: isDiaryOpen,
    })),
  });

  const projectPowerQueries = useQueries({
    queries: projects.map((project) => ({
      queryKey: [`/api/source-powers/project/${project.id}`],
      queryFn: async () => {
        const res = await fetch(`/api/source-powers/project/${project.id}`);
        if (!res.ok) throw new Error("Failed to fetch powers");
        return res.json() as Promise<Array<{ id: string; name: string; description: string; isUnlocked: 0 | 1 | 2 }>>;
      },
      enabled: isDiaryOpen,
    })),
  });

  // "+ poderes": poderes sueltos, sin área ni quest (cargados desde el modal de feedback de una
  // tarea suelta, hábito o práctica de "Tareas de hoy"). Se muestran todos, no solo los dominados.
  const { data: unassignedPowers = [] } = useQuery<Array<{ id: string; name: string; description: string; isUnlocked: 0 | 1 | 2 }>>({
    queryKey: ["/api/source-powers/none/none"],
    queryFn: async () => {
      const res = await fetch("/api/source-powers/none/none");
      if (!res.ok) throw new Error("Failed to fetch powers");
      return res.json();
    },
    enabled: isDiaryOpen,
  });

  const areaPowerGroups = areas
    .map((area, index) => ({
      id: area.id,
      name: area.name,
      color: area.color,
      powers: (areaPowerQueries[index]?.data ?? []).filter((power) => power.isUnlocked === 2),
    }))
    .filter((group) => group.powers.length > 0);

  const projectPowerGroups = projects
    .map((project, index) => ({
      id: project.id,
      name: project.name,
      color: project.icon,
      powers: (projectPowerQueries[index]?.data ?? []).filter((power) => power.isUnlocked === 2),
    }))
    .filter((group) => group.powers.length > 0);

  // Menú de áreas/quests de la tab Poderes (igual que Tools): null = todas; "none" = "+ poderes".
  const [powerSourceKey, setPowerSourceKey] = useState<string | null>(null);
  const powerTabGroups: QuestTabGroup[] = [
    ...areaPowerGroups.map((g) => ({ key: g.id, name: g.name, color: g.color, count: g.powers.length })),
    ...projectPowerGroups.map((g) => ({ key: g.id, name: g.name, count: g.powers.length })),
    ...(unassignedPowers.length > 0 ? [{ key: "none", name: "+ poderes", count: unassignedPowers.length }] : []),
  ];
  const shownAreaPowerGroups = powerSourceKey ? areaPowerGroups.filter((g) => g.id === powerSourceKey) : areaPowerGroups;
  const shownProjectPowerGroups = powerSourceKey ? projectPowerGroups.filter((g) => g.id === powerSourceKey) : projectPowerGroups;
  const shownUnassignedPowers = !powerSourceKey || powerSourceKey === "none" ? unassignedPowers : [];

  const POWER_ICON_PALETTE = [Target, Shield, Star, Sparkles, Award, Gem, Crosshair, Feather, Rocket, Anchor] as const;

  const getPowerIcon = (id: string) => {
    const hash = Array.from(id).reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return POWER_ICON_PALETTE[hash % POWER_ICON_PALETTE.length];
  };

  const renderPowerState = (power: { isUnlocked: 0 | 1 | 2 }) => {
    // Ya no hay estado "desbloqueado": uno que haya quedado en 1 se ve como bloqueado.
    if (power.isUnlocked !== 2) {
      return {
        cardClass: "border-white/7 text-[#5a5648]",
        chipClass: "bg-white/[0.03] border-white/10",
        iconColorClass: "text-[#5a5648]",
        showLock: true,
        showGlow: false,
        backgroundClass: "bg-[#0f0b07]",
      };
    }

    return {
      cardClass: "border-[#EF9F27] text-[#FAC775]",
      chipClass: "bg-gradient-to-b from-[#FAC775] to-[#EF9F27] border-transparent",
      iconColorClass: "text-[#1A1206]",
      showLock: false,
      showGlow: true,
      backgroundClass: "bg-[#2a1a00]",
    };
  };

  // "Errores" tab -- se ve como la de Poderes de arriba (misma grilla de tarjetas con ícono +
  // chip + glow). La mayoría de los errores vienen de un nodo puntual (skillId) y se agrupan
  // por su quest vía skillQuestMap, igual que Learnings/Tools -- pero acá también se puede
  // mantener presionado el fondo de un quest para agregar un error directo a esa área/proyecto
  // (sin nodo), igual patrón que source_bugs/source_powers. Por eso, a diferencia de Poderes,
  // se listan TODAS las áreas/proyectos (no solo los que ya tienen algo) -- si no, no habría
  // fondo sobre el que mantener presionado para crear el primer error de un quest vacío.
  interface JournalNodeError {
    id: string;
    skillId: string | null;
    areaId: string | null;
    projectId: string | null;
    nombre: string;
    comoSi: string;
    points: number;
    confirmed: 0 | 1;
  }

  const [selectedJournalErrorId, setSelectedJournalErrorId] = useState<string | null>(null);
  const [addErrorTarget, setAddErrorTarget] = useState<{ key: string; name: string; areaId: string | null; projectId: string | null } | null>(null);
  const [newJournalErrorName, setNewJournalErrorName] = useState("");
  const [newJournalErrorComoSi, setNewJournalErrorComoSi] = useState("");
  const journalErrorAddLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: allNodeErrors = [] } = useQuery<JournalNodeError[]>({
    queryKey: ["/api/node-errors"],
    queryFn: async () => {
      const res = await fetch("/api/node-errors");
      if (!res.ok) throw new Error("Failed to fetch node errors");
      return res.json();
    },
    enabled: isDiaryOpen,
  });

  const unassignedErrors = allNodeErrors.filter((e) => !e.skillId && !e.areaId && !e.projectId);

  interface ErrorQuestGroup {
    key: string;
    name: string;
    areaId: string | null;
    projectId: string | null;
    errors: JournalNodeError[];
  }

  const errorQuestGroups: ErrorQuestGroup[] = React.useMemo(() => {
    const groups = new Map<string, ErrorQuestGroup>();
    areas.forEach((area) => {
      groups.set(`area-${area.id}`, { key: `area-${area.id}`, name: area.name, areaId: area.id, projectId: null, errors: [] });
    });
    projects.forEach((project) => {
      groups.set(`project-${project.id}`, { key: `project-${project.id}`, name: project.name, areaId: null, projectId: project.id, errors: [] });
    });

    for (const error of allNodeErrors) {
      let key: string;
      if (error.areaId) key = `area-${error.areaId}`;
      else if (error.projectId) key = `project-${error.projectId}`;
      else if (error.skillId) key = skillQuestMap.get(error.skillId)?.key ?? "other";
      else key = "other";

      let group = groups.get(key);
      if (!group) {
        // Área/proyecto borrado, o nodo que ya no aparece en skillQuestMap -- se agrupan
        // aparte en vez de perderse.
        group = groups.get("other") ?? { key: "other", name: "Otros", areaId: null, projectId: null, errors: [] };
        groups.set("other", group);
      }
      group.errors.push(error);
    }

    return Array.from(groups.values());
  }, [allNodeErrors, skillQuestMap, areas, projects]);

  const createJournalNodeError = useMutation({
    mutationFn: async (data: { nombre: string; comoSi: string; areaId: string | null; projectId: string | null }) => {
      const res = await fetch("/api/node-errors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: data.nombre,
          comoSi: data.comoSi,
          ...(data.areaId ? { areaId: data.areaId } : {}),
          ...(data.projectId ? { projectId: data.projectId } : {}),
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create error");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/node-errors"] });
      setAddErrorTarget(null);
      setNewJournalErrorName("");
      setNewJournalErrorComoSi("");
    },
  });

  const handleCreateJournalError = () => {
    const finalName = newJournalErrorName.trim();
    if (!finalName || !addErrorTarget || createJournalNodeError.isPending) return;
    createJournalNodeError.mutate({ nombre: finalName, comoSi: newJournalErrorComoSi.trim(), areaId: addErrorTarget.areaId, projectId: addErrorTarget.projectId });
  };

  // Long-press sobre el fondo vacío de la grilla de un quest -- igual patrón que
  // handlePowersTabBackgroundLongPressStart en SkillNode.tsx: no dispara si el press empezó
  // sobre una tarjeta de error ya existente.
  const startJournalErrorAddLongPress = (group: ErrorQuestGroup) => (e: React.TouchEvent | React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.stopPropagation();
    journalErrorAddLongPressTimer.current = setTimeout(() => {
      setNewJournalErrorName("");
      setNewJournalErrorComoSi("");
      setAddErrorTarget({ key: group.key, name: group.name, areaId: group.areaId, projectId: group.projectId });
    }, 500);
  };

  const endJournalErrorAddLongPress = () => {
    if (journalErrorAddLongPressTimer.current) {
      clearTimeout(journalErrorAddLongPressTimer.current);
      journalErrorAddLongPressTimer.current = null;
    }
  };

  // Mantener presionada una tarjeta de error ya existente abre su formulario de editar/borrar
  // -- mismo patrón que startBugLongPress en AreaMenu.tsx. journalErrorLongPressCompleted evita
  // que el click que sigue al soltar el dedo dispare también la selección de la tarjeta.
  const [editingJournalError, setEditingJournalError] = useState<JournalNodeError | null>(null);
  const [editJournalErrorNombre, setEditJournalErrorNombre] = useState("");
  const [editJournalErrorComoSi, setEditJournalErrorComoSi] = useState("");
  const journalErrorEditLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const journalErrorLongPressCompleted = useRef(false);

  const startJournalErrorEditLongPress = (error: JournalNodeError) => (e: React.TouchEvent | React.MouseEvent) => {
    e.stopPropagation();
    journalErrorLongPressCompleted.current = false;
    journalErrorEditLongPressTimer.current = setTimeout(() => {
      journalErrorLongPressCompleted.current = true;
      setEditingJournalError(error);
      setEditJournalErrorNombre(error.nombre);
      setEditJournalErrorComoSi(error.comoSi);
    }, 500);
  };

  const endJournalErrorEditLongPress = () => {
    if (journalErrorEditLongPressTimer.current) {
      clearTimeout(journalErrorEditLongPressTimer.current);
      journalErrorEditLongPressTimer.current = null;
    }
  };

  const updateJournalNodeError = useMutation({
    mutationFn: async ({ id, nombre, comoSi }: { id: string; nombre: string; comoSi: string }) => {
      const res = await fetch(`/api/node-errors/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre, comoSi }),
      });
      if (!res.ok) throw new Error("Failed to update error");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/node-errors"] });
      setEditingJournalError(null);
    },
  });

  const deleteJournalNodeError = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/node-errors/${id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error("Failed to delete error");
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/node-errors"] });
      setEditingJournalError(null);
      setSelectedJournalErrorId((current) => current === id ? null : current);
    },
  });

  const handleSaveJournalError = () => {
    if (!editingJournalError) return;
    const finalName = editJournalErrorNombre.trim();
    if (!finalName || updateJournalNodeError.isPending) return;
    updateJournalNodeError.mutate({ id: editingJournalError.id, nombre: finalName, comoSi: editJournalErrorComoSi.trim() });
  };

  const handleDeleteJournalError = () => {
    if (!editingJournalError || deleteJournalNodeError.isPending) return;
    deleteJournalNodeError.mutate(editingJournalError.id);
  };

  const ERROR_ICON_PALETTE = [OctagonAlert, TriangleAlert, ShieldAlert, Bomb, Biohazard, CircleAlert, Radiation, Skull] as const;

  const getErrorIcon = (id: string) => {
    const hash = Array.from(id).reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return ERROR_ICON_PALETTE[hash % ERROR_ICON_PALETTE.length];
  };

  // Mismo esqueleto que renderPowerState -- "confirmed === 0" (recién detectado, sin
  // confirmar) hace de "isUnlocked === 0" (bloqueado), y "vencido" (barra llena) hace de
  // "isUnlocked === 2" (dominado), en naranja -- es el color de toda la sección Errores.
  const renderErrorState = (error: { confirmed: 0 | 1; points: number }) => {
    if (error.confirmed === 0) {
      return {
        cardClass: "border-white/7 text-[#5a5648]",
        chipClass: "bg-white/[0.03] border-white/10",
        iconColorClass: "text-[#5a5648]",
        showPending: true,
        showGlow: false,
        backgroundClass: "bg-[#0f0b07]",
      };
    }

    const vencido = error.points >= 50;

    return {
      cardClass: vencido ? "border-[#F97316] text-[#FDBA74]" : "border-[#F97316]/40 text-[#FDBA74]/80",
      chipClass: vencido ? "bg-gradient-to-b from-[#FDBA74] to-[#F97316] border-transparent" : "bg-[#F97316]/10 border-[#F97316]/30",
      iconColorClass: vencido ? "text-[#2a1206]" : "text-[#F97316]",
      showPending: false,
      showGlow: vencido,
      backgroundClass: vencido ? "bg-[#2a1502]" : "bg-[#1f1509]",
    };
  };

  const createCharacter = useMutation({
    mutationFn: async (data: { name: string; action: string; description: string }) => {
      const res = await fetch("/api/journal/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/characters"] }),
  });

  const updateCharacter = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name: string; action: string; description: string } }) => {
      const res = await fetch(`/api/journal/characters/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/characters"] }),
  });

  const deleteCharacter = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/journal/characters/${id}`, { method: "DELETE" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/characters"] }),
  });

  const createPlace = useMutation({
    mutationFn: async (data: { name: string; action: string; description: string }) => {
      const res = await fetch("/api/journal/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/places"] }),
  });

  const updatePlace = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name: string; action: string; description: string } }) => {
      const res = await fetch(`/api/journal/places/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/places"] }),
  });

  const deletePlace = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/journal/places/${id}`, { method: "DELETE" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/places"] }),
  });

  const createShadow = useMutation({
    mutationFn: async (data: { name: string; action: string; description: string; imageUrl?: string }) => {
      const res = await fetch("/api/journal/shadows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows"] }),
  });

  const updateShadow = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name: string; action: string; description: string; imageUrl?: string } }) => {
      const res = await fetch(`/api/journal/shadows/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows"] }),
  });

  const markShadowDefeated = useMutation({
    mutationFn: async ({ id, defeated }: { id: string; defeated: 0 | 1 }) => {
      const res = await fetch(`/api/journal/shadows/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defeated }),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows"] }),
  });

  const deleteShadow = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/journal/shadows/${id}`, { method: "DELETE" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/shadows"] }),
  });

  const createLearning = useMutation({
    mutationFn: async (data: { title: string; sentence: string }) => {
      const res = await fetch("/api/journal/learnings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/learnings"] }),
  });

  const deleteLearning = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/journal/learnings/${id}`, { method: "DELETE" });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/learnings"] }),
  });

  const createTool = useMutation({
    mutationFn: async (data: { title: string; sentence: string }) => {
      const res = await fetch("/api/journal/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/journal/tools"] }),
  });
  
  // "Nueva entrada" (JournalQuickAddDialog): se abre manteniendo apretado el título de las tabs
  // Learnings/Estrategias/Preguntas/Tools, con el tipo de esa tab ya elegido.
  const [quickAddKind, setQuickAddKind] = useState<JournalQuickAddKind | null>(null);

  return (
    <>
    <JournalQuickAddDialog
      open={quickAddKind !== null}
      onOpenChange={(open) => { if (!open) setQuickAddKind(null); }}
      initialKind={quickAddKind ?? "thought"}
    />
    <Dialog open={isDiaryOpen} modal={false} onOpenChange={(open) => !open && closeDiary()}>
      <DialogContent
        className="journal-minimal-scroll w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] sm:max-w-4xl h-[92dvh] sm:h-[75vh] p-0 overflow-hidden bg-background border-2 border-border shadow-2xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <VisuallyHidden>
          <DialogTitle>Journal</DialogTitle>
        </VisuallyHidden>
        <div className="flex h-full min-h-0 min-w-0 flex-col sm:flex-row">
          <Tabs activationMode="manual" defaultValue="achievements" className="flex-1 flex min-h-0 min-w-0 flex-col sm:flex-row" orientation={isMobile ? "horizontal" : "vertical"}>
            <TabsList className="flex w-full sm:w-auto flex-row sm:flex-col h-auto sm:h-full justify-start gap-0.5 p-1.5 rounded-none border-b-2 sm:border-b-0 sm:border-r-2 border-border bg-secondary/50 shadow-[inset_0_-4px_8px_rgba(0,0,0,0.3)] sm:shadow-[inset_-4px_0_8px_rgba(0,0,0,0.3)] dark:shadow-[inset_0_-4px_8px_rgba(0,0,0,0.3)] sm:dark:shadow-[inset_-4px_0_8px_rgba(0,0,0,0.3)] overflow-x-auto">
              <TabsTrigger value="achievements" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-achievements" title="Achievements">
                <Scroll className="h-5 w-5" />
              </TabsTrigger>
              <div className="h-px bg-border/50 my-1 mx-1" />
              <TabsTrigger value="skills" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-skills" title="Skills">
                <SkillsSparkIcon className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="profile" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-profile" title="Mi Perfil">
                <User className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="learnings" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-learnings" title="Learnings">
                <Lightbulb className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="discoveries" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-discoveries" title="Descubrimientos">
                <Telescope className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="struggles" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-struggles" title="Me cuesta">
                <Mountain className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="tools" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-tools" title="Tools">
                <Wrench className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="errores" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-errores" title="Errores">
                <Circle className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="aciertos" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-aciertos" title="Aciertos">
                <CircleCheck className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="strategies" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-strategies" title="Estrategias">
                <Split className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="questions" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-questions" title="Preguntas">
                <HelpCircle className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="objetivos" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-objetivos" title="Objetivos">
                <Target className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="powers" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-powers" title="Poderes">
                <Shield className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="logros" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-logros" title="Logros">
                <Trophy className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="body" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-body" title="Fuerza">
                <BicepsFlexed className="h-5 w-5" />
              </TabsTrigger>
              <TabsTrigger value="bestiary" className="shrink-0 p-2.5 rounded data-[state=active]:bg-secondary data-[state=active]:shadow-inner text-muted-foreground data-[state=active]:text-foreground transition-all" data-testid="tab-bestiary" title="Bestiary">
                <BookOpen className="h-5 w-5" />
              </TabsTrigger>
            </TabsList>
            
            <div className="flex-1 p-3 sm:p-6 bg-background flex flex-col min-h-0 min-w-0">
              <div className="mb-4 pb-3 border-b border-border">
                <h2 className="text-xl font-bold tracking-tight text-foreground">Journal</h2>
                <div className="h-0.5 w-16 bg-gradient-to-r from-muted-foreground to-transparent mt-2" />
              </div>
              
              <TabsContent value="achievements" className="flex-1 min-h-0 min-w-0 mt-0">
                <AchievementsSection learnings={learnings} tools={tools} thoughts={thoughts} />
              </TabsContent>

              <TabsContent value="logros" className="flex-1 min-h-0 min-w-0 mt-0">
                <AchievementsHall />
              </TabsContent>

              <TabsContent value="skills" className="flex-1 min-h-0 min-w-0 mt-0">
                <SkillsGridJournal skillId="" />
              </TabsContent>
              
              <TabsContent value="bestiary" className="flex-1 min-h-0 min-w-0 mt-0">
                <BestiarySection
                  entries={shadows}
                  isLoading={loadingShadows}
                  onAdd={(data) => createShadow.mutate(data)}
                  onEdit={(id, data) => updateShadow.mutate({ id, data })}
                  onDelete={(id) => deleteShadow.mutate(id)}
                  onMarkDefeated={(id, defeated) => markShadowDefeated.mutate({ id, defeated })}
                />
              </TabsContent>
              
              <TabsContent value="learnings" className="flex-1 min-h-0 min-w-0 mt-0">
                <LearningsSection
                  onTitleLongPress={() => setQuickAddKind("learning")}
                  entries={learnings}
                  isLoading={loadingLearnings}
                  questMap={skillQuestMap}
                  onDelete={(id) => deleteLearning.mutate(id)}
                  onUpdate={async (id, data) => {
                    await fetch(`/api/journal/learnings/${id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(data),
                    });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/learnings"] });
                  }}
                />
              </TabsContent>
              
              <TabsContent value="discoveries" className="flex-1 min-h-0 min-w-0 mt-0">
                <LearningsSection
                  variant="discoveries"
                  onTitleLongPress={() => setQuickAddKind("discovery")}
                  entries={discoveries}
                  isLoading={loadingDiscoveries}
                  questMap={skillQuestMap}
                  onDelete={async (id) => {
                    await fetch(`/api/journal/discoveries/${id}`, { method: "DELETE" });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/discoveries"] });
                  }}
                  onUpdate={async (id, data) => {
                    await fetch(`/api/journal/discoveries/${id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(data),
                    });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/discoveries"] });
                  }}
                />
              </TabsContent>

              <TabsContent value="struggles" className="flex-1 min-h-0 min-w-0 mt-0">
                <JournalStrugglesSection enabled={isDiaryOpen} />
              </TabsContent>

              <TabsContent value="strategies" className="flex-1 min-h-0 min-w-0 mt-0">
                <LearningsSection
                  variant="strategies"
                  onTitleLongPress={() => setQuickAddKind("strategy")}
                  entries={strategies}
                  isLoading={loadingStrategies}
                  questMap={skillQuestMap}
                  onDelete={async (id) => {
                    await fetch(`/api/journal/strategies/${id}`, { method: "DELETE" });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/strategies"] });
                  }}
                  onUpdate={async (id, data) => {
                    await fetch(`/api/journal/strategies/${id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(data),
                    });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/strategies"] });
                  }}
                />
              </TabsContent>

              <TabsContent value="questions" className="flex-1 min-h-0 min-w-0 mt-0">
                <LearningsSection
                  variant="questions"
                  onTitleLongPress={() => setQuickAddKind("question")}
                  entries={journalQuestions}
                  isLoading={loadingJournalQuestions}
                  questMap={skillQuestMap}
                  onAssignQuest={assignQuestionToQuest}
                  onAddAsReflectionNode={addQuestionAsReflectionNode}
                  onDelete={async (id) => {
                    await fetch(`/api/journal/questions/${id}`, { method: "DELETE" });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/questions"] });
                  }}
                  onUpdate={async (id, data) => {
                    await fetch(`/api/journal/questions/${id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(data),
                    });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/questions"] });
                  }}
                />
              </TabsContent>

              <TabsContent value="tools" className="flex-1 min-h-0 min-w-0 mt-0">
                <ToolsSection
                  onTitleLongPress={() => setQuickAddKind("tool")}
                  entries={tools}
                  isLoading={loadingTools}
                  questMap={skillQuestMap}
                  onDelete={(id) => {
                    fetch(`/api/journal/tools/${id}`, { method: "DELETE" });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/tools"] });
                  }}
                  onUpdate={async (id, data) => {
                    await fetch(`/api/journal/tools/${id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(data),
                    });
                    queryClient.invalidateQueries({ queryKey: ["/api/journal/tools"] });
                  }}
                />
              </TabsContent>

              <TabsContent value="objetivos" className="flex-1 min-h-0 min-w-0 mt-0">
                <CompletedGoalsJournal />
              </TabsContent>

              <TabsContent value="powers" className="flex-1 min-h-0 min-w-0 mt-0">
                <div className="flex h-full flex-col gap-4">
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-sm text-muted-foreground">
                      Aquí aparecen los poderes ya dominados en tus áreas y proyectos.
                    </p>
                  </div>

                  {areaPowerGroups.length === 0 && projectPowerGroups.length === 0 && unassignedPowers.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/70 bg-muted/10 p-6 text-center text-sm text-muted-foreground">
                      Aún no tienes poderes dominados en áreas o proyectos.
                    </div>
                  ) : (
                    <div className="flex-1 space-y-4 overflow-y-auto pr-1 minimal-scrollbar">
                      <QuestFilterTabs
                        groups={powerTabGroups}
                        selectedKey={powerSourceKey}
                        onSelect={setPowerSourceKey}
                        totalCount={powerTabGroups.reduce((sum, g) => sum + g.count, 0)}
                      />
                      {shownUnassignedPowers.length > 0 && (
                        <section data-testid="journal-unassigned-powers">
                          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">+ poderes</h3>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {shownUnassignedPowers.map((power) => {
                              const state = renderPowerState(power);
                              const PowerIcon = getPowerIcon(power.id);
                              const isSelected = selectedPowerId === power.id;
                              return (
                                <button
                                  key={power.id}
                                  type="button"
                                  onClick={() => setSelectedPowerId((current) => current === power.id ? null : power.id)}
                                  className={`relative flex min-h-[60px] w-full items-start gap-2 overflow-hidden rounded-lg border p-2 text-left text-xs font-medium transition-all ${state.cardClass} ${state.backgroundClass}`}
                                >
                                  <span className={`relative flex h-8 w-8 flex-none items-center justify-center rounded-md border ${state.chipClass}`}>
                                    <PowerIcon className={`h-4 w-4 ${state.iconColorClass}`} />
                                    {state.showLock && (
                                      <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/15 bg-[#1D1911]">
                                        <Lock className="h-2 w-2 text-[#7A7161]" />
                                      </span>
                                    )}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate">{power.name}</p>
                                    {isSelected && power.description ? (
                                      <p className="mt-1 text-[11px] leading-snug text-muted-foreground break-words">{power.description}</p>
                                    ) : null}
                                  </div>
                                  {state.showGlow && (
                                    <div className="pointer-events-none absolute inset-0 rounded-lg bg-[linear-gradient(135deg,rgba(239,159,39,0.2)_0%,rgba(186,117,23,0.06)_100%)]" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </section>
                      )}

                      {shownAreaPowerGroups.length > 0 && (
                        <section>
                          <Accordion type="multiple" className="space-y-2" defaultValue={shownAreaPowerGroups.map((group) => `area-${group.id}`)}>
                            {shownAreaPowerGroups.map((group) => (
                              <AccordionItem key={group.id} value={`area-${group.id}`} className="rounded-lg border border-border/50 bg-background/70">
                                <AccordionTrigger className="px-3 py-2 text-left hover:no-underline">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium">{group.name}</span>
                                    <span className="text-xs text-muted-foreground">({group.powers.length})</span>
                                  </div>
                                </AccordionTrigger>
                                <AccordionContent className="px-3 pb-3">
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {group.powers.map((power) => {
                                      const state = renderPowerState(power);
                                      const PowerIcon = getPowerIcon(power.id);
                                      const isSelected = selectedPowerId === power.id;

                                      return (
                                        <button
                                          key={power.id}
                                          type="button"
                                          onClick={() => setSelectedPowerId((current) => current === power.id ? null : power.id)}
                                          className={`relative flex min-h-[60px] w-full items-start gap-2 overflow-hidden rounded-lg border p-2 text-left text-xs font-medium transition-all ${state.cardClass} ${state.backgroundClass}`}
                                        >
                                          <span className={`relative flex h-8 w-8 flex-none items-center justify-center rounded-md border ${state.chipClass}`}>
                                            <PowerIcon className={`h-4 w-4 ${state.iconColorClass}`} />
                                            {state.showLock && (
                                              <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/15 bg-[#1D1911]">
                                                <Lock className="h-2 w-2 text-[#7A7161]" />
                                              </span>
                                            )}
                                          </span>
                                          <div className="min-w-0 flex-1">
                                            <p className="truncate">{power.name}</p>
                                            {isSelected && power.description ? (
                                              <p className="mt-1 text-[11px] leading-snug text-muted-foreground break-words">{power.description}</p>
                                            ) : null}
                                          </div>
                                          {state.showGlow && (
                                            <div className="pointer-events-none absolute inset-0 rounded-lg bg-[linear-gradient(135deg,rgba(239,159,39,0.2)_0%,rgba(186,117,23,0.06)_100%)]" />
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </AccordionContent>
                              </AccordionItem>
                            ))}
                          </Accordion>
                        </section>
                      )}

                      {shownProjectPowerGroups.length > 0 && (
                        <section>
                          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Proyectos</h3>
                          <Accordion type="multiple" className="space-y-2" defaultValue={shownProjectPowerGroups.map((group) => `project-${group.id}`)}>
                            {shownProjectPowerGroups.map((group) => (
                              <AccordionItem key={group.id} value={`project-${group.id}`} className="rounded-lg border border-border/50 bg-background/70">
                                <AccordionTrigger className="px-3 py-2 text-left hover:no-underline">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium">{group.name}</span>
                                    <span className="text-xs text-muted-foreground">({group.powers.length})</span>
                                  </div>
                                </AccordionTrigger>
                                <AccordionContent className="px-3 pb-3">
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {group.powers.map((power) => {
                                      const state = renderPowerState(power);
                                      const PowerIcon = getPowerIcon(power.id);
                                      const isSelected = selectedPowerId === power.id;

                                      return (
                                        <button
                                          key={power.id}
                                          type="button"
                                          onClick={() => setSelectedPowerId((current) => current === power.id ? null : power.id)}
                                          className={`relative flex min-h-[60px] w-full items-start gap-2 overflow-hidden rounded-lg border p-2 text-left text-xs font-medium transition-all ${state.cardClass} ${state.backgroundClass}`}
                                        >
                                          <span className={`relative flex h-8 w-8 flex-none items-center justify-center rounded-md border ${state.chipClass}`}>
                                            <PowerIcon className={`h-4 w-4 ${state.iconColorClass}`} />
                                            {state.showLock && (
                                              <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/15 bg-[#1D1911]">
                                                <Lock className="h-2 w-2 text-[#7A7161]" />
                                              </span>
                                            )}
                                          </span>
                                          <div className="min-w-0 flex-1">
                                            <p className="truncate">{power.name}</p>
                                            {isSelected && power.description ? (
                                              <p className="mt-1 text-[11px] leading-snug text-muted-foreground break-words">{power.description}</p>
                                            ) : null}
                                          </div>
                                          {state.showGlow && (
                                            <div className="pointer-events-none absolute inset-0 rounded-lg bg-[linear-gradient(135deg,rgba(239,159,39,0.2)_0%,rgba(186,117,23,0.06)_100%)]" />
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </AccordionContent>
                              </AccordionItem>
                            ))}
                          </Accordion>
                        </section>
                      )}
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="errores" className="flex-1 min-h-0 min-w-0 mt-0">
                <Tabs defaultValue="activos" className="flex h-full flex-col">
                  <TabsList className="w-fit mb-3">
                    <TabsTrigger value="activos" className="text-xs" data-testid="bugs-subtab-activos">
                      <Circle className="h-3.5 w-3.5 mr-1" />
                      Bugs
                    </TabsTrigger>
                    <TabsTrigger value="debugueados" className="text-xs" data-testid="bugs-subtab-debugueados">
                      <Check className="h-3.5 w-3.5 mr-1" />
                      Debugueados
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="activos" className="flex-1 min-h-0 mt-0 overflow-y-auto pr-1 minimal-scrollbar">
                    {/* "+ errores": errores sueltos, sin nodo ni área/quest (cargados desde el modal de
                        feedback de una tarea suelta, hábito o práctica de "Tareas de hoy"). No tienen
                        bug de área/quest, así que no aparecen en la lista de bugs de abajo. */}
                    {unassignedErrors.length > 0 && (
                      <section className="mb-4" data-testid="journal-unassigned-errors">
                        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">+ errores</h3>
                        <div className="space-y-2">
                          {unassignedErrors.map((error) => {
                            const bar = getErrorBarBlocks(error.points);
                            const isSelected = selectedJournalErrorId === error.id;
                            return (
                              <button
                                key={error.id}
                                type="button"
                                onClick={() => setSelectedJournalErrorId(isSelected ? null : error.id)}
                                className="w-full rounded-lg border border-border/60 bg-muted/30 p-3 text-left transition-colors hover:bg-muted/50"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-sm font-medium truncate">{error.nombre}</p>
                                  <span className="text-[11px] text-muted-foreground shrink-0">
                                    {error.confirmed ? `${Math.abs(error.points)} / 50${error.points < 0 ? " (en contra)" : ""}` : "Sin confirmar"}
                                  </span>
                                </div>
                                {error.confirmed === 1 && (
                                  <div className="mt-2 w-full h-2 flex gap-0.5">
                                    {Array.from({ length: 5 }).map((_, index) => (
                                      <div
                                        key={index}
                                        className={`flex-1 h-full rounded-sm ${index < bar.count ? (bar.color === "red" ? "bg-red-500" : "bg-emerald-500") : "bg-muted"}`}
                                      />
                                    ))}
                                  </div>
                                )}
                                {isSelected && error.comoSi && (
                                  <p className="mt-2 text-xs text-muted-foreground break-words">¿Cómo sí? {error.comoSi}</p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}
                    <AllAreaBugsModalWrapper open={isDiaryOpen} embedded />
                  </TabsContent>

                  <TabsContent value="debugueados" className="flex-1 min-h-0 mt-0 overflow-y-auto pr-1 minimal-scrollbar">
                    <AllAreaBugsModalWrapper open={isDiaryOpen} embedded onlyResolved />
                  </TabsContent>
                </Tabs>
              </TabsContent>

              {/* Aciertos: igual que Errores (misma lista, registros y barra), sin categoría. */}
              <TabsContent value="aciertos" className="flex-1 min-h-0 min-w-0 mt-0">
                <Tabs defaultValue="activos" className="flex h-full flex-col">
                  <TabsList className="w-fit mb-3">
                    <TabsTrigger value="activos" className="text-xs" data-testid="aciertos-subtab-activos">
                      <CircleCheck className="h-3.5 w-3.5 mr-1" />
                      Aciertos
                    </TabsTrigger>
                    <TabsTrigger value="consolidados" className="text-xs" data-testid="aciertos-subtab-consolidados">
                      <Check className="h-3.5 w-3.5 mr-1" />
                      Consolidados
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="activos" className="flex-1 min-h-0 mt-0 overflow-y-auto pr-1 minimal-scrollbar">
                    <AllAreaBugsModalWrapper open={isDiaryOpen} embedded kind="acierto" />
                  </TabsContent>

                  <TabsContent value="consolidados" className="flex-1 min-h-0 mt-0 overflow-y-auto pr-1 minimal-scrollbar">
                    <AllAreaBugsModalWrapper open={isDiaryOpen} embedded onlyResolved kind="acierto" />
                  </TabsContent>
                </Tabs>
              </TabsContent>

              <TabsContent value="profile" className="flex-1 min-h-0 min-w-0 mt-0">
                <ProfileSection />
              </TabsContent>

              <TabsContent value="body" className="flex-1 min-h-0 min-w-0 mt-0">
                <BodyStrengthPanel />
              </TabsContent>
            </div>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>

    </>
  );
}


function SkillCanvas({ onOpenProgress }: { onOpenProgress: () => void }) {
  const { 
    activeArea, 
    activeProject, 
    toggleSkillStatus, 
    toggleProjectSkillStatus,
    activeParentSkillId,
    parentSkillStack,
    subSkills,
    exitSubSkillTree,
    toggleSubSkillStatus,
    deleteSubSkillTree,
    showCompleted,
    questCompletedCelebration,
    questCelebrationText,
    showQuestUpdatedPopup,
    hideQuestUpdatedPopup,
    addSkill,
    updateSkill,
    updateProjectSkill
  } = useSkillTree();
  const { isMenuOpen } = useMenu();
  const isMobile = useIsMobile();
  
  const [isStuckDialogOpen, setIsStuckDialogOpen] = useState(false);
  const [stuckStep, setStuckStep] = useState(0);
  const [stuckProblem, setStuckProblem] = useState("");
  const [stuckSkill, setStuckSkill] = useState("");
  const [stuckAction, setStuckAction] = useState("");
  const [stuckTitle, setStuckTitle] = useState("");
  const [selectedNavLevelId, setSelectedNavLevelId] = useState<string | null>(null);
  const [viewingLevelSubtitle, setViewingLevelSubtitle] = useState<{ subtitle: string; description: string } | null>(null);

  const handleStuckDialogClose = (open: boolean) => {
    if (!open) {
      setStuckStep(0);
      setStuckProblem("");
      setStuckSkill("");
      setStuckAction("");
      setStuckTitle("");
    }
    setIsStuckDialogOpen(open);
  };

  const handleCreateStuckNode = async () => {
    const activeItem = activeArea || activeProject;
    if (!activeItem) return;
    
    const skills = activeItem.skills;
    
    // Sort skills by level then by Y position (skill tree order)
    const sortedSkills = [...skills].sort((a, b) => {
      if (a.level !== b.level) return a.level - b.level;
      return a.y - b.y;
    });
    
    // Find the first "objective quest" node in the visible levels
    let targetSkill = sortedSkills.find(s => 
      s.title.toLowerCase() === "objective quest" || 
      s.title.toLowerCase() === "next challenge" || 
      s.title.toLowerCase() === "next challange"
    );
    
    // If no "objective quest" found, find the first node of the next level after current visible
    if (!targetSkill) {
      // Get visible levels, filtering out staged levels if end-of-area is active
      const visibleLevels = calculateVisibleLevels(skills, (activeItem as any)?.endOfAreaLevel);
      const visibleLevelArray = Array.from(visibleLevels).sort((a, b) => a - b);
      const maxVisibleLevel = visibleLevelArray.length > 0 ? Math.max(...visibleLevelArray) : 0;
      
      // Find the first node of the next level (maxVisibleLevel + 1)
      const nextLevel = maxVisibleLevel + 1;
      const nextLevelSkills = sortedSkills.filter(s => s.level === nextLevel);
      
      if (nextLevelSkills.length > 0) {
        // Get the first node of next level (lowest Y position)
        targetSkill = nextLevelSkills.reduce((min, s) => s.y < min.y ? s : min, nextLevelSkills[0]);
      } else {
        // No next level exists, use first node of the highest visible level
        const highestLevelSkills = sortedSkills.filter(s => s.level === maxVisibleLevel);
        if (highestLevelSkills.length > 0) {
          targetSkill = highestLevelSkills.reduce((min, s) => s.y < min.y ? s : min, highestLevelSkills[0]);
        }
      }
    }
    
    // Use target skill position or create at end
    const targetX = targetSkill ? targetSkill.x : 50;
    const targetY = targetSkill ? targetSkill.y : (skills.length > 0 ? Math.max(...skills.map((s: Skill) => s.y)) + 80 : 100);
    const targetLevel = targetSkill ? targetSkill.level : (skills.length > 0 ? Math.max(...skills.map((s: Skill) => s.level)) : 1);
    const targetLevelPosition = targetSkill ? targetSkill.levelPosition : 1;
    
    const newSkill: Omit<Skill, "id"> = {
      areaId: activeArea ? activeArea.id : undefined,
      projectId: activeProject ? activeProject.id : undefined,
      parentSkillId: undefined,
      title: stuckTitle,
      description: stuckAction,
      feedback: `Problema: ${stuckProblem}\n\nHabilidad necesaria: ${stuckSkill}`,
      status: "available" as const,
      x: targetX,
      y: targetY,
      dependencies: [],
      manualLock: 0 as 0 | 1,
      isFinalNode: 0 as 0 | 1,
      level: targetLevel,
      levelPosition: targetLevelPosition
    };
    
    // Always update the target skill (whether it's "objective quest" or first node of next level)
    if (targetSkill) {
      const updates = {
        title: stuckTitle,
        description: stuckAction,
        feedback: `Problema: ${stuckProblem}\n\nHabilidad necesaria: ${stuckSkill}`
      };
      if (activeArea) {
        updateSkill(activeArea.id, targetSkill.id, updates);
      } else if (activeProject) {
        updateProjectSkill(activeProject.id, targetSkill.id, updates);
      }
    } else {
      // Only create new if no target skill exists at all
      if (activeArea) {
        await addSkill(activeArea.id, newSkill);
      } else if (activeProject) {
        await addSkill(activeProject.id, newSkill);
      }
    }
    
    handleStuckDialogClose(false);
  };

  const activeItem = activeArea || activeProject;
  const isProject = !activeArea && !!activeProject;
  const isSubSkillView = !!activeParentSkillId;

  // Auto-scroll from the first level down to the newly unlocked node whenever
  // the active area/quest (or sub-skill tree) changes.
  const scrollContextKey = isSubSkillView
    ? `sub:${activeParentSkillId}`
    : activeItem
      ? `${isProject ? "project" : "area"}:${activeItem.id}`
      : null;
  const previousScrollContextRef = useRef<string | null>(null);

  useEffect(() => {
    if (!scrollContextKey || previousScrollContextRef.current === scrollContextKey) {
      return;
    }
    previousScrollContextRef.current = scrollContextKey;

    const relevantSkills = isSubSkillView ? subSkills : (activeItem?.skills ?? []);
    if (relevantSkills.length === 0) return;

    const visibleLevelsForScroll = isSubSkillView
      ? calculateVisibleLevels(relevantSkills)
      : calculateVisibleLevels(relevantSkills, (activeItem as any)?.endOfAreaLevel);
    const visibleForScroll = relevantSkills.filter((s: Skill) => visibleLevelsForScroll.has(s.level));
    const targetSkill =
      visibleForScroll.find((s: Skill) => s.status === "available") ||
      visibleForScroll.find((s: Skill) => s.status !== "mastered") ||
      null;

    if (!targetSkill) return;

    // The node list is swapped inside an AnimatePresence with mode="wait" (keyed by
    // area/quest/sub-tree id), so the previous content exits (~0.4s) before the new
    // nodes mount. Poll for the target node instead of guessing a fixed delay.
    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 40; // ~2s at 50ms, comfortably covers the exit+enter transition

    const tryScroll = () => {
      if (cancelled) return;

      const container = document.querySelector('[data-skill-canvas-scroll="true"]');
      const targetElement = document.querySelector(`[data-skill-id="${targetSkill.id}"]`);

      if (container && targetElement) {
        // Start at the very top (first level) so the scroll visibly travels down to the unlocked node.
        // Must be an instant jump: the container has `scroll-smooth` (CSS scroll-behavior: smooth),
        // so a plain `scrollTop = 0` assignment would itself animate smoothly and then get interrupted
        // by the scrollIntoView below before it ever reaches the top — skipping the "start at the top"
        // moment entirely. Passing behavior: "instant" explicitly overrides the CSS smooth behavior.
        container.scrollTo({ top: 0, left: container.scrollLeft, behavior: "instant" });
        window.setTimeout(() => {
          if (!cancelled) {
            targetElement.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
          }
        }, 60);
        return;
      }

      attempts += 1;
      if (attempts < maxAttempts) {
        window.setTimeout(tryScroll, 50);
      }
    };

    const initialTimer = window.setTimeout(tryScroll, 50);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
    };
  }, [scrollContextKey, isSubSkillView, subSkills, activeItem]);

  if (isSubSkillView) {
    const currentParent = parentSkillStack[parentSkillStack.length - 1];
    
    // Apply the same visibility logic to sub-skills
    const subSkillVisibleLevels = calculateVisibleLevels(subSkills);
    const visibleSkills = subSkills.filter((s: Skill) => subSkillVisibleLevels.has(s.level));

    // DEBUG: Log subskill visible skills with coordinate details
    console.log("[SkillCanvas SubSkills] visibleSkills:", visibleSkills.map(s => `level:${s.level} pos:${s.levelPosition} x:${s.x} y:${s.y} title:${s.title}`));

    // Calculate availableNodePosition for each level (Rule 6: distance-based opacity)
    const availableNodesByLevel = new Map<number, number | null>();
    visibleSkills.forEach((skill: Skill) => {
      if (!availableNodesByLevel.has(skill.level)) {
        const levelSkills = visibleSkills.filter((s: Skill) => s.level === skill.level);
        const availableNode = levelSkills.find((s: Skill) => s.status === "available");
        availableNodesByLevel.set(skill.level, availableNode?.levelPosition ?? null);
      }
    });

    const firstSkillOfLevel = new Set<string>();
    const levelGroups = new Map<number, typeof visibleSkills>();
    
    visibleSkills.forEach((skill: Skill) => {
      if (!levelGroups.has(skill.level)) {
        levelGroups.set(skill.level, []);
      }
      levelGroups.get(skill.level)!.push(skill);
    });
    
    levelGroups.forEach((skills) => {
      const firstSkill = skills.reduce((min: Skill, s: Skill) => s.y < min.y ? s : min, skills[0]);
      if (firstSkill) {
        firstSkillOfLevel.add(firstSkill.id);
      }
    });

    const maxY = visibleSkills.length > 0 ? Math.max(...visibleSkills.map((s: Skill) => s.y), 400) : 400;
    const containerHeight = maxY + 200;
    const maxX = visibleSkills.length > 0 ? Math.max(...visibleSkills.map((s: Skill) => s.x), 50) : 50;
    const containerMinWidth = `calc(${maxX}% + 100px)`;

    return (
      <div className="flex-1 relative overflow-hidden bg-background flex flex-col">
        <AnimatePresence>
          {showCompleted && (
            <motion.div
              className="absolute inset-0 flex items-center justify-center pointer-events-none z-50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <motion.span
                className="text-4xl font-bold tracking-widest uppercase text-foreground"
                initial={{ y: 100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -100, opacity: 0 }}
                transition={{ duration: 0.5, ease: "easeOut" }}
              >
                completed
              </motion.span>
            </motion.div>
          )}
        </AnimatePresence>
        <QuestCompletedCelebration celebration={questCompletedCelebration} />
        <QuestUpdatedCelebration text={questCelebrationText} />
        <QuestUpdatedPopup show={showQuestUpdatedPopup} onClose={hideQuestUpdatedPopup} />
        <div className="flex-1 overflow-y-auto p-8 scroll-smooth scrollbar-hide" data-skill-canvas-scroll="true">
          <div className="w-full relative max-w-4xl mx-auto mt-2 min-h-full">
            
            {/* En el flujo (no absoluto), como el header de la vista principal: si el título es
                largo y ocupa varias líneas empuja la red de nodos en vez de quedar encima. */}
            <div className="relative z-10 mb-8 pb-6 border-b border-border/50">
              <div className="flex items-start gap-3 mb-2">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={exitSubSkillTree}
                  data-testid="button-back"
                >
                  <ArrowLeft className="h-5 w-5" />
                </Button>
                <h2 className="min-w-0 break-words text-2xl font-bold tracking-tight">
                  {currentParent?.title || "SubQuests"}
                </h2>
              </div>
              <p className="text-muted-foreground max-w-md text-sm leading-relaxed ml-11">
                Completa cada paso para avanzar
              </p>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <button
                    className="text-muted-foreground/50 hover:text-destructive text-xs ml-11 mt-1 flex items-center gap-1 transition-colors"
                    data-testid="button-delete-subtree"
                  >
                    <Trash2 className="h-3 w-3" />
                    Borrar skill tree
                  </button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>¿Eliminar skill tree de "{currentParent?.title}"?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Esta acción no se puede deshacer. Se eliminarán permanentemente todas las sub-habilidades de este nodo.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={async () => {
                        try {
                          await deleteSubSkillTree();
                        } catch (error) {
                          console.error("Error al borrar las sub-habilidades:", error);
                          alert("Error al borrar las sub-habilidades. Por favor, intenta de nuevo.");
                        }
                      }}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Eliminar
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>

            <div 
              className="relative transition-all duration-500 ease-in-out overflow-x-auto sm:overflow-x-hidden scrollbar-hide"
              style={{ height: `${containerHeight}px`, minHeight: "600px", width: "100%", minWidth: containerMinWidth }}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeParentSkillId}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.4 }}
                  className="w-full h-full relative"
                >
                  {Array.from(levelGroups.entries()).sort((a, b) => a[0] - b[0]).flatMap(([level, skills]) => {
                    const sortedByY = [...skills].sort((a, b) => a.y - b.y);
                    const connections = [];
                    const itemColor = "text-zinc-800 dark:text-zinc-200";
                    
                    for (let i = 0; i < sortedByY.length - 1; i++) {
                      const parentSkill = sortedByY[i];
                      const childSkill = sortedByY[i + 1];
                      const isActive = parentSkill.status === "mastered";
                      
                      connections.push(
                        <SkillConnection
                          key={`${parentSkill.id}-${childSkill.id}`}
                          start={parentSkill}
                          end={childSkill}
                          active={isActive}
                          areaColor={itemColor}
                        />
                      );
                    }
                    
                    return connections;
                  })}

                  {visibleSkills.map((skill: Skill, index: number) => {
                    const itemColor = "text-zinc-800 dark:text-zinc-200";
                    const handleClick = () => toggleSubSkillStatus(skill.id);
                    return (
                      <SkillNode
                        key={skill.id}
                        skill={skill}
                        areaColor={itemColor}
                        onClick={handleClick}
                        isFirstOfLevel={firstSkillOfLevel.has(skill.id)}
                        isOnboardingTarget={index === 0}
                        availableNodePosition={availableNodesByLevel.get(skill.level) ?? null}
                      />
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!activeItem) return null;

  const visibleLevels = calculateVisibleLevels(activeItem.skills, (activeItem as any)?.endOfAreaLevel);
  // Always show +3 levels ahead: nextLevelToAssign + 2 (current level + 3)
  // If nextLevelToAssign = 2, show levels up to 4 (but we want 1,2,3,4,5, so it's +3 from 2)
  // So max level = nextLevelToAssign + 2
  const maxAllowedLevel = activeItem.nextLevelToAssign + 2;
  const validVisibleLevels = new Set(Array.from(visibleLevels).filter(level => level <= maxAllowedLevel));
  const visibleSkills = activeItem.skills
    .filter((s: Skill) => validVisibleLevels.has(s.level))
    .sort((a: Skill, b: Skill) => {
      if (a.level !== b.level) return a.level - b.level;
      return a.y - b.y;
    });

  // DEBUG: Log visible skills order after sorting with full coordinate details
  console.log("[SkillCanvas] visibleSkills after sorting:", visibleSkills.map(s => `level:${s.level} pos:${s.levelPosition} x:${s.x} y:${s.y} title:${s.title}`));
  
  // Also log as structured objects for easier inspection
  console.log("[SkillCanvas] visibleSkills details:", visibleSkills.map(s => ({
    title: s.title,
    level: s.level,
    levelPosition: s.levelPosition,
    x: s.x,
    y: s.y,
    status: s.status
  })));

  // Calculate availableNodePosition for each level (Rule 6: distance-based opacity)
  const availableNodesByLevel = new Map<number, number | null>();
  visibleSkills.forEach((skill: Skill) => {
    if (!availableNodesByLevel.has(skill.level)) {
      const levelSkills = visibleSkills.filter((s: Skill) => s.level === skill.level);
      const availableNode = levelSkills.find((s: Skill) => s.status === "available");
      availableNodesByLevel.set(skill.level, availableNode?.levelPosition ?? null);
    }
  });

  // Find the first skill of each level (lowest Y position per level)
  const firstSkillOfLevel = new Set<string>();
  const levelGroups = new Map<number, typeof visibleSkills>();
  
  visibleSkills.forEach(skill => {
    if (!levelGroups.has(skill.level)) {
      levelGroups.set(skill.level, []);
    }
    levelGroups.get(skill.level)!.push(skill);
  });
  
  console.log("[SkillCanvas] levelGroups keys (in order):", Array.from(levelGroups.keys()).sort((a, b) => a - b));
  
  levelGroups.forEach((skills) => {
    const firstSkill = skills.reduce((min, s) => s.y < min.y ? s : min, skills[0]);
    if (firstSkill) {
      firstSkillOfLevel.add(firstSkill.id);
    }
  });

  const maxY = Math.max(...visibleSkills.map((s: Skill) => s.y), 400);
  const containerHeight = maxY + 200;
  const maxX = visibleSkills.length > 0 ? Math.max(...visibleSkills.map((s: Skill) => s.x), 50) : 50;
  const containerMinWidth = `calc(${maxX}% + 100px)`;
  const nextPendingSkill = visibleSkills.find((s: Skill) => s.status === "available") || visibleSkills.find((s: Skill) => s.status !== "mastered") || null;
  const levelSubtitles = isProject ? (activeProject?.levelSubtitles || {}) : (activeArea?.levelSubtitles || {});
  const levelSubtitleDescriptions = isProject ? (activeProject?.levelSubtitleDescriptions || {}) : (activeArea?.levelSubtitleDescriptions || {});
  const navLevels: LevelNavItem[] = Array.from(levelGroups.keys())
    .sort((a, b) => a - b)
    .map((level) => {
      const subtitle = (levelSubtitles[level.toString()] || "").trim();
      const navContainer = isProject ? activeProject : activeArea;
      const isCumbre = !!navContainer && (navContainer.milestoneLevels || []).includes(level) && navContainer.endOfAreaLevel !== level;
      return {
        id: level.toString(),
        title: subtitle || `Nivel ${level}`,
        cumbre: isCumbre ? { title: cumbreTitleOf(navContainer!, level), reached: isCumbreReached(navContainer!, level) } : null,
      };
    });
  const fallbackNavLevelId = nextPendingSkill ? nextPendingSkill.level.toString() : navLevels[0]?.id ?? null;
  const activeNavLevelId = selectedNavLevelId && navLevels.some((level) => level.id === selectedNavLevelId)
    ? selectedNavLevelId
    : fallbackNavLevelId;

  const handleSelectLevel = (levelId: string) => {
    setSelectedNavLevelId(levelId);
    const numericLevel = Number(levelId);
    if (!Number.isFinite(numericLevel)) return;

    const levelSkills = visibleSkills
      .filter((skill) => skill.level === numericLevel)
      .sort((a, b) => a.y - b.y);

    if (levelSkills.length === 0) return;

    const preferredSkill =
      levelSkills.find((skill) => skill.status === "available") ||
      levelSkills.find((skill) => skill.status !== "mastered") ||
      levelSkills[0];

    const targetElement = document.querySelector(`[data-skill-id="${preferredSkill.id}"]`);
    if (!targetElement) return;

    targetElement.scrollIntoView({
      behavior: "smooth",
      block: "center",
      inline: "nearest",
    });
  };

  const scrollToPendingNode = () => {
    if (!nextPendingSkill) return;

    const targetElement = document.querySelector(`[data-skill-id="${nextPendingSkill.id}"]`);
    if (!targetElement) return;

    targetElement.scrollIntoView({
      behavior: "smooth",
      block: "center",
      inline: "nearest",
    });
  };

  return (
    <div className="flex-1 relative bg-background flex flex-col overflow-auto">
      {!isMobile && navLevels.length > 0 && (
        <LevelNavigationPanel
          levels={navLevels}
          activeLevelId={activeNavLevelId}
          onSelect={handleSelectLevel}
          title="NIVELES"
          side="right"
          widthPx={300}
        />
      )}
      <AnimatePresence>
        {showCompleted && (
          <motion.div
            className="absolute inset-0 flex items-center justify-center pointer-events-none z-50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.span
              className="text-4xl font-bold tracking-widest uppercase text-foreground"
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -100, opacity: 0 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
            >
              completed
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
      <QuestCompletedCelebration celebration={questCompletedCelebration} />
      <QuestUpdatedCelebration text={questCelebrationText} />
      <QuestUpdatedPopup show={showQuestUpdatedPopup} onClose={hideQuestUpdatedPopup} />
      <div className="flex-1 overflow-y-auto p-8 scroll-smooth scrollbar-hide" data-skill-canvas-scroll="true">
        <div className="w-full relative max-w-4xl mx-auto min-h-full" data-cumbre-anchor>
          
          {/* Sticky Progress Bar */}
          <div className="sticky top-0 z-20 py-3 mb-6 -mx-8 px-8">
            <div className="flex items-center justify-between gap-2">
              <GoalsButton />
              <div className="w-28 flex-shrink-0">
                <button
                  type="button"
                  onClick={onOpenProgress}
                  className="w-full text-left"
                  title="Abrir Progress Tracker"
                  data-testid="button-open-progress-from-bar"
                >
                  <ProgressBar skills={activeItem.skills} size="sm" areaOrProjectId={activeItem.id} unlockedLevel={activeItem.unlockedLevel} />
                </button>
              </div>
            </div>
          </div>

          {/* Header Section */}
          <div className="mb-8 pb-6 border-b border-border/50">
            {/* Title */}
            <div className="mb-4">
              <h2 className="text-2xl font-bold tracking-tight">
                {activeItem.name}
              </h2>
            </div>

            {/* Completed Badge */}
            {(() => {
              const skills = isProject ? activeProject?.skills : activeArea?.skills;
              const endOfAreaLevel = isProject ? activeProject?.endOfAreaLevel : activeArea?.endOfAreaLevel;
              
              // Show "Completed" only when:
              // 1. endOfAreaLevel is set (star was placed on a specific level)
              // 2. The final node of that level has status === "mastered"
              return endOfAreaLevel != null && skills?.some(
                s => s.level === endOfAreaLevel && s.isFinalNode === 1 && s.status === "mastered"
              );
            })() && (
              <div className="mb-3">
                <span className="text-sm text-zinc-600 dark:text-zinc-400">
                  Completed
                </span>
              </div>
            )}

            {/* Description */}
            <p className="text-muted-foreground max-w-md text-sm leading-relaxed mb-3">
              {activeItem.description}
            </p>

            {/* Stuck Button */}
            <button
              onClick={() => setIsStuckDialogOpen(true)}
              className="text-xs text-muted-foreground/60 hover:text-muted-foreground transition-colors"
              data-testid="button-stuck"
            >
              Estoy trabada
            </button>
          </div>

          <Dialog open={isStuckDialogOpen} onOpenChange={handleStuckDialogClose}>
            <DialogContent className="sm:max-w-[400px] border-0 shadow-2xl">
              <div className="min-h-[200px] flex flex-col">
                <AnimatePresence mode="wait">
                  {stuckStep === 0 && (
                    <motion.div
                      key="stuck-step-0"
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.2 }}
                      className="flex-1 flex flex-col"
                    >
                      <Label className="text-xs text-muted-foreground uppercase tracking-wide mb-3">
                        ¿Dónde está el problema concreto?
                      </Label>
                      <Textarea
                        value={stuckProblem}
                        onChange={(e) => setStuckProblem(e.target.value)}
                        placeholder="Describe el problema..."
                        rows={3}
                        className="border-0 bg-muted/50 focus-visible:ring-0 focus-visible:bg-muted resize-none"
                        data-testid="input-stuck-problem"
                        autoFocus
                      />
                      <div className="flex justify-end mt-auto pt-6">
                        <Button 
                          variant="ghost" 
                          size="icon"
                          onClick={() => setStuckStep(1)}
                          className="h-10 w-10 bg-muted/50 hover:bg-muted"
                          data-testid="button-stuck-next-1"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </Button>
                      </div>
                    </motion.div>
                  )}

                  {stuckStep === 1 && (
                    <motion.div
                      key="stuck-step-1"
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.2 }}
                      className="flex-1 flex flex-col"
                    >
                      <Label className="text-xs text-muted-foreground uppercase tracking-wide mb-3">
                        Entonces, ¿qué habilidad necesito desarrollar ahora?
                      </Label>
                      <Textarea
                        value={stuckSkill}
                        onChange={(e) => setStuckSkill(e.target.value)}
                        placeholder="La habilidad que necesitas..."
                        rows={3}
                        className="border-0 bg-muted/50 focus-visible:ring-0 focus-visible:bg-muted resize-none"
                        data-testid="input-stuck-skill"
                        autoFocus
                      />
                      <div className="flex justify-between mt-auto pt-6">
                        <Button 
                          variant="ghost" 
                          size="icon"
                          onClick={() => setStuckStep(0)}
                          className="h-10 w-10 bg-muted/50 hover:bg-muted"
                          data-testid="button-stuck-prev-1"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon"
                          onClick={() => setStuckStep(2)}
                          className="h-10 w-10 bg-muted/50 hover:bg-muted"
                          data-testid="button-stuck-next-2"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </Button>
                      </div>
                    </motion.div>
                  )}

                  {stuckStep === 2 && (
                    <motion.div
                      key="stuck-step-2"
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.2 }}
                      className="flex-1 flex flex-col gap-4"
                    >
                      <div>
                        <Label className="text-xs text-muted-foreground uppercase tracking-wide mb-2 block">
                          ¿Qué acción concreta entrena esa habilidad?
                        </Label>
                        <Textarea
                          value={stuckAction}
                          onChange={(e) => setStuckAction(e.target.value)}
                          placeholder="La acción que entrena la habilidad..."
                          rows={2}
                          className="border-0 bg-muted/50 focus-visible:ring-0 focus-visible:bg-muted resize-none"
                          data-testid="input-stuck-action"
                          autoFocus
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground uppercase tracking-wide mb-2 block">
                          Escribilo en tres palabras
                        </Label>
                        <Input
                          value={stuckTitle}
                          onChange={(e) => {
                            const words = e.target.value.split(/\s+/).filter(w => w.length > 0);
                            if (words.length <= 3) {
                              setStuckTitle(e.target.value);
                            } else {
                              setStuckTitle(words.slice(0, 3).join(" "));
                            }
                          }}
                          placeholder="Título del nodo..."
                          className="border-0 bg-muted/50 focus-visible:ring-0 focus-visible:bg-muted"
                          data-testid="input-stuck-title"
                        />
                      </div>
                      <div className="flex justify-between mt-auto pt-4">
                        <Button 
                          variant="ghost" 
                          size="icon"
                          onClick={() => setStuckStep(1)}
                          className="h-10 w-10 bg-muted/50 hover:bg-muted"
                          data-testid="button-stuck-prev-2"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </Button>
                        <Button 
                          onClick={handleCreateStuckNode}
                          disabled={!stuckTitle.trim()}
                          className="border-0"
                          data-testid="button-create-stuck-node"
                        >
                          Crear nodo
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </DialogContent>
          </Dialog>

          <div 
            className="relative transition-all duration-500 ease-in-out overflow-x-auto sm:overflow-x-hidden scrollbar-hide"
            style={{ height: `${containerHeight}px`, minHeight: "600px", width: "100%", minWidth: containerMinWidth }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeItem.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.4 }}
                className="w-full h-full relative"
              >
                {/* Connections - based on visual Y position */}
                {Array.from(levelGroups.entries()).sort((a, b) => a[0] - b[0]).flatMap(([level, skills]) => {
                  const sortedByY = [...skills].sort((a, b) => a.y - b.y);
                  const connections = [];
                  const itemColor = 'color' in activeItem ? (activeItem.color as string) : "#fbbf24";

                  for (let i = 0; i < sortedByY.length - 1; i++) {
                    const parentSkill = sortedByY[i];
                    const childSkill = sortedByY[i + 1];
                    const isActive = parentSkill.status === "mastered";

                    connections.push(
                      <SkillConnection
                        key={`${parentSkill.id}-${childSkill.id}`}
                        start={parentSkill}
                        end={childSkill}
                        active={isActive}
                        areaColor={itemColor}
                      />
                    );
                  }

                  return connections;
                })}

                {/* Level Quest Labels */}
                {Array.from(levelGroups.entries()).sort((a, b) => a[0] - b[0]).flatMap(([level, skills]) => {
                  const sortedByY = [...skills].sort((a, b) => a.y - b.y);
                  if (sortedByY.length === 0) return [];
                  
                  const firstSkill = sortedByY[0];
                  const lastSkill = sortedByY[sortedByY.length - 1];
                  
                  // Check if all skills in level are mastered
                  const levelCompleted = skills.every(s => s.status === "mastered");
                  
                  // Find the first available (not mastered) node, or use first node if all are mastered
                  const firstAvailableSkill = sortedByY.find(s => s.status !== "mastered") || firstSkill;
                  
                  // Calculate midY: if level is completed, use middle position; otherwise use first available node
                  const midY = levelCompleted ? (firstSkill.y + lastSkill.y) / 2 : firstAvailableSkill.y;
                  
                  // Determine quest text based on the level position of the first available node
                  let questText = "Completed Quest:";
                  if (!levelCompleted) {
                    // If the first available node is the second node of the level (levelPosition === 2), show "New Quest"
                    // Otherwise show "Updated Quest" for subsequent nodes
                    questText = firstAvailableSkill.levelPosition === 2 ? "New Quest:" : "Updated Quest:";
                  }
                  
                  // Get level subtitle
                  const subtitle = levelSubtitles[level.toString()] || "";
                  const subtitleDescription = levelSubtitleDescriptions[level.toString()] || "";

                  // Si no hay subtítulo, no mostrar nada
                  if (!subtitle) return [];

                  const isNewOrUpdatedQuest = !levelCompleted;
                  
                  // Calculate max width: the label must stay left of the node it's
                  // labeling. The node is horizontally centered (-translate-x-1/2) at
                  // firstAvailableSkill.x%, positioned with "left: x%" of THIS SAME
                  // absolutely-positioned canvas div - and the label below is an
                  // absolute sibling inside that identical container. So "%" is the
                  // exact coordinate system the node itself uses; it's correct no
                  // matter how wide the canvas actually renders (full viewport on
                  // mobile, or narrower than the viewport next to a desktop sidebar -
                  // see the vw-vs-% note in the style below, that's a *different*,
                  // outer safety cap, not this one).
                  // IMPORTANT: no artificial floor here - a fixed minimum (e.g. "at least
                  // 30%") would exceed the real gap for any node positioned before ~45%,
                  // letting long subtitles overlap the node instead of wrapping onto more
                  // lines. The only floor is a small readability minimum, applied below.
                  const maxWidthPercent = firstAvailableSkill.x;
                  
                  return [<motion.div
                    key={`quest-label-${level}-${activeItem.id}`}
                    initial={{ opacity: 0 }}
                    whileInView={isNewOrUpdatedQuest ? { opacity: 1 } : undefined}
                    transition={isNewOrUpdatedQuest ? { 
                      duration: 0.8,
                      ease: "easeIn"
                    } : undefined}
                    viewport={isNewOrUpdatedQuest ? { once: false, amount: 0.5 } : undefined}
                    className={cn(
                      // No whitespace-nowrap here (on any breakpoint): with a maxWidth in
                      // place, nowrap doesn't clip the text - it just keeps it on one line
                      // and lets it overflow straight through the node/next label instead
                      // of wrapping. Wrapping (see break-words below) is what actually
                      // keeps long subtitles inside their allotted width.
                      "absolute -translate-y-1/2 flex flex-col items-start z-30",
                      "md:left-[20px]",
                      "left-[8px]",
                      "md:block",
                      !isMenuOpen && "block",
                      isMenuOpen && "md:block hidden"
                    )}
                    style={{
                      top: `${midY}px`,
                      // Primary bound is "%" of this canvas (calc(X% - 40px)): that's the
                      // node's own coordinate system, so it's exact regardless of how wide
                      // the canvas renders - e.g. narrower than the viewport next to a
                      // desktop sidebar, where a vw-based width used to overshoot past the
                      // node because vw doesn't know about the sidebar eating into the
                      // canvas's real width. We subtract ~40px (node radius + a small gap)
                      // so the label wraps before it ever reaches the node's circle instead
                      // of overlapping it. "calc(100vw - 24px)" is kept only as an outer
                      // safety cap so it can never cross the real screen edge, and max(64px, ...)
                      // gives it a small readable floor.
                      maxWidth: `max(64px, min(calc(${maxWidthPercent}% - 40px), calc(100vw - 24px), 640px))`,
                    }}
                  >
                    <div 
                      className={`text-xs font-bold tracking-wider uppercase ${isNewOrUpdatedQuest ? 'text-amber-400' : 'text-muted-foreground'}`}
                      style={{
                        ...(isNewOrUpdatedQuest && {
                          textShadow: "0 0 20px rgba(251, 191, 36, 0.8), 0 0 40px rgba(251, 191, 36, 0.5), 0 0 60px rgba(251, 191, 36, 0.3)",
                        }),
                        letterSpacing: "0.15em",
                        fontSize: "clamp(0.5rem, 2vw, 0.75rem)"
                      }}
                    >
                      {questText.replace(":", "")}
                    </div>
                    <div
                      className={`font-level font-bold mt-1 break-words ${isNewOrUpdatedQuest ? 'text-amber-300' : 'text-muted-foreground'} ${subtitleDescription ? 'cursor-pointer hover:underline' : ''}`}
                      style={{
                        ...(isNewOrUpdatedQuest && {
                          textShadow: "0 0 15px rgba(251, 191, 36, 0.6), 0 0 30px rgba(251, 191, 36, 0.3)",
                        }),
                        letterSpacing: "0.05em",
                        fontSize: "clamp(0.875rem, 3vw, 1.125rem)"
                      }}
                      onClick={(e) => {
                        if (!subtitleDescription) return;
                        e.stopPropagation();
                        setViewingLevelSubtitle({ subtitle, description: subtitleDescription });
                      }}
                    >
                      {subtitle}
                    </div>
                  </motion.div>];
                })}

                {/* Nodes */}
                {visibleSkills.length > 0 && console.log("[SkillCanvas] About to render visibleSkills:", visibleSkills.map(s => `level:${s.level} pos:${s.levelPosition} x:${s.x} y:${s.y} title:${s.title}`)) || null}
                {visibleSkills.map((skill, index) => {
                  const itemColor = 'color' in activeItem ? (activeItem.color as string) : "text-zinc-800 dark:text-zinc-200";
                  const handleClick = isProject 
                    ? () => toggleProjectSkillStatus(activeItem.id, skill.id)
                    : () => toggleSkillStatus(activeItem.id, skill.id);
                  return (
                    <SkillNode
                      key={skill.id}
                      skill={skill}
                      areaColor={itemColor}
                      onClick={handleClick}
                      isFirstOfLevel={firstSkillOfLevel.has(skill.id)}
                      isOnboardingTarget={index === 0}
                      availableNodePosition={availableNodesByLevel.get(skill.level) ?? null}
                    />
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Cumbre: fija en pantalla, en el margen libre (ver CumbreCard). */}
          {(isProject ? activeProject : activeArea) && (
            <CumbreCard container={(isProject ? activeProject : activeArea)!} />
          )}
        </div>
      </div>

      {nextPendingSkill && (
        <button
          type="button"
          onClick={scrollToPendingNode}
          className="fixed bottom-4 right-4 z-40 h-10 w-10 rounded-full border border-border/40 bg-background/80 text-muted-foreground/70 backdrop-blur-md transition-colors hover:text-foreground"
          title="Ir al nodo habilitado por confirmar"
          data-testid="button-scroll-to-pending-node"
        >
          <ChevronDown className="h-5 w-5 mx-auto" />
        </button>
      )}

      <Dialog open={!!viewingLevelSubtitle} onOpenChange={(open) => !open && setViewingLevelSubtitle(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-level font-bold">{viewingLevelSubtitle?.subtitle}</DialogTitle>
          </DialogHeader>
          <p className="font-description text-sm text-muted-foreground whitespace-pre-wrap">
            {viewingLevelSubtitle?.description}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SkillTreePage() {
  const { user } = useAuth();
  const { showOnboarding, closeGuide, markComplete } = useOnboarding(user?.id?.toString());
  const [isDesignerOpen, setIsDesignerOpen] = useState(false);
  const [isProgressOpen, setIsProgressOpen] = useState(false);
  const [isHabitsOpen, setIsHabitsOpen] = useState(false);
  const [isStrengthOpen, setIsStrengthOpen] = useState(false);
  const [isMealTrackerOpen, setIsMealTrackerOpen] = useState(false);
  const [isBookTrackerOpen, setIsBookTrackerOpen] = useState(false);
  const [isQuestionsOpen, setIsQuestionsOpen] = useState(false);
  const [isEvidenceBoardOpen, setIsEvidenceBoardOpen] = useState(false);
  const [isFinancialGoalsOpen, setIsFinancialGoalsOpen] = useState(false);
  const [isAllAreaBugsOpen, setIsAllAreaBugsOpen] = useState(false);
  const [isHomeNeedsOpen, setIsHomeNeedsOpen] = useState(false);
  const [isClothingInventoryOpen, setIsClothingInventoryOpen] = useState(false);
  const [isRadarMapOpen, setIsRadarMapOpen] = useState(false);
  const [isTodayProgressOpen, setIsTodayProgressOpen] = useState(false);
  
  const handleCompleteOnboarding = () => {
    if (user?.id) {
      markComplete(user.id.toString());
    }
    closeGuide();
  };
  
  return (
    <DiaryProvider>
      <AreaXpPopupProvider>
        <SkillTreeProvider>
          <TodayProgressPopupProvider>
          <LevelUpCelebrationProvider>
          <PowerCelebrationProvider>
          <XpPopupProvider>
          <BodyProgressProvider>
          <BodyGainPopupProvider>
          <BugProgressPopupProvider>
          <ErrorProgressPopupProvider>
          <ErrorCelebrationProvider>
          <InsightsCounterPopupProvider>
          <PendingRewardsProvider>
          <NodeConfirmFeedbackProvider>
            <MenuProvider>
              <div className="flex h-screen w-full bg-background text-foreground overflow-hidden font-body selection:bg-primary/30">
                <TopRightControls onOpenDesigner={() => setIsDesignerOpen(true)} onOpenHabits={() => setIsHabitsOpen(true)} onOpenStrength={() => setIsStrengthOpen(true)} onOpenMealTracker={() => setIsMealTrackerOpen(true)} onOpenQuestions={() => setIsQuestionsOpen(true)} onOpenEvidenceBoard={() => setIsEvidenceBoardOpen(true)} onOpenFinancialGoals={() => setIsFinancialGoalsOpen(true)} onOpenBookTracker={() => setIsBookTrackerOpen(true)} onOpenAllAreaBugs={() => setIsAllAreaBugsOpen(true)} onOpenHomeNeeds={() => setIsHomeNeedsOpen(true)} onOpenClothingInventory={() => setIsClothingInventoryOpen(true)} onOpenTodayProgress={() => setIsTodayProgressOpen(true)} onOpenRadarMap={() => setIsRadarMapOpen(true)} />
                <ProgressModal open={isProgressOpen} onOpenChange={setIsProgressOpen} />
                <TodayProgressModal open={isTodayProgressOpen} onOpenChange={setIsTodayProgressOpen} />
                <SkillDesigner open={isDesignerOpen} onOpenChange={setIsDesignerOpen} />
                <HabitStreakModal open={isHabitsOpen} onOpenChange={setIsHabitsOpen} />
                <SpaceRepetitionModal open={isStrengthOpen} onOpenChange={setIsStrengthOpen} />
                <MealTrackerModal open={isMealTrackerOpen} onOpenChange={setIsMealTrackerOpen} />
                <BookTrackerModalWrapper open={isBookTrackerOpen} onOpenChange={setIsBookTrackerOpen} />
                <QuestionsTrackerModalWrapper open={isQuestionsOpen} onOpenChange={setIsQuestionsOpen} />
                <EvidenceBoardModalWrapper open={isEvidenceBoardOpen} onOpenChange={setIsEvidenceBoardOpen} />
                <FinancialGoalsModalWrapper open={isFinancialGoalsOpen} onOpenChange={setIsFinancialGoalsOpen} />
                <AllAreaBugsModalWrapper open={isAllAreaBugsOpen} onOpenChange={setIsAllAreaBugsOpen} />
                <HomeNeedsModalWrapper open={isHomeNeedsOpen} onOpenChange={setIsHomeNeedsOpen} />
                <ClothingInventoryModalWrapper open={isClothingInventoryOpen} onOpenChange={setIsClothingInventoryOpen} />
                <RadarSkillMapModal open={isRadarMapOpen} onOpenChange={setIsRadarMapOpen} />
                <AreaMenu />
                <SkillCanvas onOpenProgress={() => setIsProgressOpen(true)} />
                <QuestDiary />
                <OnboardingGuide isOpen={showOnboarding} onComplete={handleCompleteOnboarding} />
              </div>
            </MenuProvider>
          </NodeConfirmFeedbackProvider>
          </PendingRewardsProvider>
          </InsightsCounterPopupProvider>
          </ErrorCelebrationProvider>
          </ErrorProgressPopupProvider>
          </BugProgressPopupProvider>
          </BodyGainPopupProvider>
          </BodyProgressProvider>
          </XpPopupProvider>
          </PowerCelebrationProvider>
          </LevelUpCelebrationProvider>
          </TodayProgressPopupProvider>
        </SkillTreeProvider>
      </AreaXpPopupProvider>
    </DiaryProvider>
  );
}
