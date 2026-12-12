import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage, isPreviousLevelCompleted } from "./storage";
import { db } from "./db";
import { eq } from "drizzle-orm";
import { insertAreaSchema, insertSkillSchema, insertProjectSchema, insertJournalCharacterSchema, insertJournalPlaceSchema, insertJournalShadowSchema, insertJournalShadowPageSchema, insertProfileValueSchema, insertProfileLikeSchema, insertJournalLearningSchema, insertJournalStrategySchema, insertJournalDiscoverySchema, insertJournalStruggleSchema, struggleStatusForLevel, type StruggleHistoryEntry, insertJournalQuestionSchema, insertJournalToolSchema, insertJournalThoughtSchema, insertProfileMissionSchema, insertProfileAboutEntrySchema, insertProfileConceptSchema, insertProfileLimitingBeliefSchema, insertProfileExperienceSchema, insertProfileContributionSchema, insertUserSkillsProgressSchema, insertSourceDescriptionSchema, insertSourceGrowthSchema, insertSourceObjectiveSchema, insertSourceBeliefSchema, insertSourceVisionSchema, insertSourcePowersSchema, insertSourceBugSchema, insertSourceBugRecordSchema, insertNodeErrorSchema, insertGlobalSkillSchema, insertHabitSchema, insertHabitRecordSchema, insertSpaceRepetitionPracticeSchema, insertRewiringTrackerSchema, STRATEGY_LABELS, type StrategyLabel, type JournalStrategy, type InsertSpaceRepetitionPractice, type SpaceRepetitionPractice, type RewiringTracker, skills, areas, projects, spaceRepetitionPractices } from "@shared/schema";
import { fromError } from "zod-validation-error";
import { z } from "zod";
import cookieParser from "cookie-parser";
import crypto from "crypto";
import Busboy from "busboy";
import { importFinanceFile } from "./finance-ai-import";
import { financeChat, chatRequestSchema } from "./finance-ai-chat";
import { FinanceAiError } from "./gemini";
import { financeCategoryNames } from "./finance-ai-data";

const __dirname = process.cwd();

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

const SESSION_COOKIE_NAME = "session_id";
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

async function sessionMiddleware(req: Request, res: Response, next: NextFunction) {
  const sessionId = req.cookies?.[SESSION_COOKIE_NAME];
  
  if (sessionId) {
    const session = await storage.getSession(sessionId);
    if (session && new Date(session.expiresAt) > new Date()) {
      req.userId = session.userId;
    }
  }
  
  next();
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.userId) {
    res.status(401).json({ message: "No autenticado" });
    return;
  }
  next();
}

async function verifySkillOwnership(skillOrId: string | { areaId: string | null; projectId: string | null; parentSkillId: string | null }, userId: string, maxDepth = 10): Promise<boolean> {
  const skill = typeof skillOrId === "string" 
    ? await storage.getSkill(skillOrId) 
    : skillOrId;
  
  if (!skill) return false;
  if (maxDepth <= 0) return false;
  
  if (skill.areaId) {
    const area = await storage.getArea(skill.areaId);
    return area !== undefined && area.userId === userId;
  }
  
  if (skill.projectId) {
    const project = await storage.getProject(skill.projectId);
    return project !== undefined && project.userId === userId;
  }
  
  if (skill.parentSkillId) {
    return verifySkillOwnership(skill.parentSkillId, userId, maxDepth - 1);
  }
  
  return false;
}

// A node still shows its generated name when its title is blank, "Nodo N" or the
// "Asigná un paso" default every generated level starts with.
function isDefaultPlaceholderTitle(title: string | null | undefined): boolean {
  const t = (title ?? "").trim();
  return t === "" || t === "Asigná un paso" || /^Nodo \d+$/.test(t);
}

// When a node is moved into another level it should take the slot of one still-default
// placeholder there instead of being appended on top of the full set, so the target
// level keeps its node count (e.g. moved node + 5 defaults, not 7). Removes the first
// (lowest levelPosition, i.e. top-most) unconfirmed, default-named, non-skeleton node of
// the target level - including the level's "available" node when it's still generic -
// rewiring anything that depended on it onto its own dependencies (mirrors deleteSkill).
// Returns a refreshed skill list plus the removed node's levelPosition (the slot the
// moved node should take), or the list as given and null when nothing was removed.
async function removeOneDefaultPlaceholder(
  allSkills: any[],
  targetLevel: number,
  movedSkillId: string,
  parentType: "area" | "project",
  parentId: string,
): Promise<{ allSkills: any[]; removedPosition: number | null }> {
  const removable = allSkills
    .filter(s =>
      s.level === targetLevel &&
      s.id !== movedSkillId &&
      s.status !== "mastered" &&
      s.isAutoComplete !== 1 &&
      (s.levelPosition ?? 0) > 1 &&
      isDefaultPlaceholderTitle(s.title)
    )
    .sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0))[0];

  if (!removable) return { allSkills, removedPosition: null };

  const inheritedDeps: string[] = Array.isArray(removable.dependencies) ? removable.dependencies : [];
  const dependents = allSkills.filter(s =>
    s.id !== removable.id &&
    Array.isArray(s.dependencies) &&
    s.dependencies.includes(removable.id)
  );
  for (const dep of dependents) {
    const rewired = Array.from(new Set([
      ...dep.dependencies.filter((d: string) => d !== removable.id),
      ...inheritedDeps,
    ]));
    await storage.updateSkill(dep.id, { dependencies: rewired });
  }

  await storage.deleteSkill(removable.id);

  const refreshed = parentType === "area"
    ? await storage.getSkills(parentId)
    : await storage.getProjectSkills(parentId);
  return { allSkills: refreshed, removedPosition: removable.levelPosition ?? null };
}

// Moving the unlocked level's last non-confirmed node (typically its "available" final
// node) out of it leaves that level fully mastered - i.e. completed. Run the same
// level-up the regular "confirm final node" flow does: bump unlockedLevel and make the
// next level's first real node available, instead of leaving the next level visible
// but with every node locked. Starred levels (endOfAreaLevel) are left alone - that's
// quest completion, not a level-up. Returns the opened level, or null.
async function openNextLevelIfSourceCompleted(
  sourceLevel: number,
  parentType: "area" | "project",
  parentId: string,
): Promise<number | null> {
  const parent = parentType === "area"
    ? await storage.getArea(parentId)
    : await storage.getProject(parentId);
  if (!parent || parent.unlockedLevel !== sourceLevel) return null;
  if (parent.endOfAreaLevel === sourceLevel) return null;

  const allSkills = parentType === "area"
    ? await storage.getSkills(parentId)
    : await storage.getProjectSkills(parentId);
  const sourceSkills = allSkills.filter(s => s.level === sourceLevel);
  if (sourceSkills.length === 0 || sourceSkills.some(s => s.status !== "mastered")) return null;

  const nextLevel = sourceLevel + 1;
  if (!allSkills.some(s => s.level === nextLevel)) {
    if (parentType === "area") {
      await storage.generateLevelWithSkills(parentId, nextLevel, 0);
    } else {
      await storage.generateProjectLevelWithSkills(parentId, nextLevel, 0);
    }
  }

  const nextLevelToAssign = Math.max(parent.nextLevelToAssign ?? 0, nextLevel + 3);
  if (parentType === "area") {
    await storage.updateArea(parentId, { unlockedLevel: nextLevel, nextLevelToAssign });
  } else {
    await storage.updateProject(parentId, { unlockedLevel: nextLevel, nextLevelToAssign });
  }

  const parentInfo = {
    areaId: parentType === "area" ? parentId : undefined,
    projectId: parentType === "project" ? parentId : undefined,
  };
  await storage.recalculateYCoordinates(parentInfo);
  await storage.recalculateFinalNodes(nextLevel, parentInfo);
  await storage.recalculateAvailableStatus(nextLevel, parentInfo);
  return nextLevel;
}

// Un subskill logrado en el mapa de habilidades se registra como nodo SideQuest confirmado en el
// skill tree del área con el mismo nombre que la zona del mapa, y nace como poder del área ya
// dominado (si ya hay uno con ese nombre no se duplica). null si no hay un área con ese nombre.
// node: "create" crea el nodo ya confirmado; "skip" no toca el árbol (el nodo ya existe y se
// confirma por otro lado); { confirmId } confirma ese nodo pendiente si sigue en el área (el de
// una habilidad agendada) y, si ya no existe, crea uno confirmado como siempre.
async function findAreaByName(userId: string, areaName: string) {
  const name = areaName.trim().toLowerCase();
  return (await storage.getAreas(userId)).find(a => !a.archived && a.name.trim().toLowerCase() === name);
}
async function renameRadarZone(userId: string, oldName: string, newName: string) {
  const user = await storage.getUserById(userId);
  const data = user?.radarMaps as any;
  if (!data || !Array.isArray(data.areas)) return;
  const old = oldName.trim().toLowerCase();
  const zones = data.areas.filter((z: any) => typeof z?.name === "string" && z.name.trim().toLowerCase() === old);
  if (!zones.length) return;
  for (const z of zones) z.name = newName;
  await storage.updateUserRadarMaps(userId, data);
}
async function logRadarSideQuest(
  userId: string,
  areaName: string,
  title: string,
  description: string,
  node: "create" | "skip" | { confirmId: string } = "create",
) {
  const match = await findAreaByName(userId, areaName);
  if (!match) return null;
  let nodeId: string | null = null;
  if (node !== "skip") {
    const pendingNode = typeof node === "object" ? await storage.getSkill(node.confirmId) : undefined;
    if (pendingNode && pendingNode.areaId === match.id) {
      nodeId = pendingNode.id;
      if (pendingNode.status !== "mastered") {
        await storage.updateSkill(pendingNode.id, { status: "mastered", completedAt: new Date() });
        await storage.recalculateAvailableStatus(pendingNode.level, { areaId: match.id });
      }
    } else {
      nodeId = await createLoggedSideQuestNode({ areaId: match.id }, userId, title);
    }
  }
  const existingPowers = await storage.getSourcePowers(userId, "area", match.id);
  const alreadyExists = existingPowers.some(p => p.name.trim().toLowerCase() === title.toLowerCase());
  let power = null;
  if (!alreadyExists) {
    const created = await storage.createSourcePower({ userId, areaId: match.id, name: title, description });
    power = (await storage.updateSourcePower(created.id, { isUnlocked: 2 })) ?? created;
  }
  // areaId/nodeId: el mapa los pasa a la app para abrir el modal de feedback de ese nodo.
  return { power, areaId: match.id, nodeId };
}

// Habilidad del mapa de habilidades agendada en "Tareas de hoy": el mapa guarda en el eje
// `sched[j] = <id de la tarea>` (j = índice de la habilidad). Confirmar esa tarea desbloquea la
// habilidad igual que tocarla en el mapa (sube el nivel del eje y registra el SideQuest + poder),
// siempre que siga siendo la próxima del eje. El vínculo se borra al usarse.
// Las actividades de un eje (leaf.acts[nivel] = [{n, d}]) guardan el id de su tarea en `t`: la
// tarea y la actividad quedan sincronizadas en los dos sentidos (confirmar/desconfirmar marca
// la actividad como hecha/pendiente, igual que tocarla o "Volver a bloquear" en el mapa).
const RADAR_PER = 5;
async function syncRadarForTask(userId: string, taskId: string, done: 0 | 1, hasNode: boolean) {
  const user = await storage.getUserById(userId);
  const data = user?.radarMaps as any;
  if (!data || !Array.isArray(data.areas)) return null;
  for (const zone of data.areas) {
    for (const root of Array.isArray(zone?.maps) ? zone.maps : []) {
      const leaves: any[] = [];
      for (const c of Array.isArray(root?.children) ? root.children : []) {
        if (Array.isArray(c?.children)) leaves.push(...c.children);
        else leaves.push(c);
      }
      for (const leaf of leaves) {
        const acts = leaf?.acts && typeof leaf.acts === "object" ? Object.values(leaf.acts).flat() as any[] : [];
        const act = acts.find(x => x && x.t === taskId);
        if (act) {
          if (!!act.d !== (done === 1)) {
            act.d = done === 1;
            await storage.updateUserRadarMaps(userId, data);
          }
          // Actividad agendada sin nodo propio (de antes de que se crearan al agendarlas): al
          // confirmarla queda igual como SideQuest confirmado, vinculado a la tarea.
          if (done === 1 && !hasNode) {
            const match = await findAreaByName(userId, String(zone.name ?? ""));
            const nodeId = match ? await createLoggedSideQuestNode({ areaId: match.id }, userId, String(act.n ?? "")) : null;
            if (nodeId) {
              await storage.updateManualTodayTask(taskId, { linkedSkillId: nodeId });
              return { title: String(act.n ?? ""), power: null };
            }
          }
          return null;
        }
        if (done !== 1 || !leaf?.sched || typeof leaf.sched !== "object") continue;
        const key = Object.keys(leaf.sched).find(k => leaf.sched[k] === taskId);
        if (key === undefined) continue;
        const j = Number(key);
        delete leaf.sched[key];
        const title = leaf.tiers?.[Math.floor(j / RADAR_PER)]?.[j % RADAR_PER];
        const unlock = leaf.level === j && typeof title === "string" && !!title;
        if (unlock) {
          leaf.level = j + 1;
          // Era el foco del mapa (leaf.foco = j): confirmarla lo cumple.
          if (leaf.foco === j) delete leaf.foco;
        }
        await storage.updateUserRadarMaps(userId, data);
        if (!unlock) return null;
        const description = typeof leaf.descs?.[j] === "string" ? leaf.descs[j] : "";
        // Si la tarea ya tiene su nodo SideQuest (se creó pendiente al agendarla), ese nodo lo
        // confirma la app junto con la tarea (con su XP/pop-ups): acá no se crea otro.
        const result = await logRadarSideQuest(userId, String(zone.name ?? ""), title, description, hasNode ? "skip" : "create");
        return { title: title as string, power: result?.power ?? null };
      }
    }
  }
  return null;
}

// Target-level order after a move: the moved node takes the exact slot of the placeholder
// it replaced (so it fills the top-most generic node first); with no placeholder replaced
// it's appended at the end.
function orderWithMovedInSlot(targetOthers: any[], movedSkill: any, removedPosition: number | null): any[] {
  const others = [...targetOthers].sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0));
  const insertAt = removedPosition === null
    ? others.length
    : others.filter(s => (s.levelPosition ?? 0) < removedPosition).length;
  return [...others.slice(0, insertAt), movedSkill, ...others.slice(insertAt)];
}

// Busca (por título, sin importar mayúsculas) o crea la estrategia en las "Estrategias" del
// Journal. Con `count`, suma un uso (victoria sobre un error, o acierto): si no se pasa una
// etiqueta, una "Para intentar" que se usó pasa a "Útil". `label` la pisa siempre.
// Guardarla o pasarla a "Útil" también suma +1, salvo que en la misma llamada ya se contó un uso.
const usefulBonus = (before: StrategyLabel | null, after: StrategyLabel) =>
  after === "util" && before !== "util" ? 1 : 0;

async function upsertJournalStrategy(
  userId: string,
  estrategia: string | null | undefined,
  skillId: string | null,
  opts: { count: boolean; label?: StrategyLabel },
): Promise<{ strategy: JournalStrategy; created: boolean } | null> {
  const title = (estrategia ?? "").trim();
  if (!title) return null;
  const existing = await storage.getJournalStrategies(userId);
  const key = title.toLocaleLowerCase();
  const found = existing.find((s) => s.title.trim().toLocaleLowerCase() === key);
  if (!found) {
    const strategy = await storage.createJournalStrategy({
      userId,
      skillId,
      title,
      sentence: "",
      label: opts.label ?? (opts.count ? "util" : "para-intentar"),
      // Un uso, o nacer "Útil": +1 (no se suman los dos).
      useCount: opts.count || opts.label === "util" ? 1 : 0,
    } as any);
    return { strategy, created: true };
  }
  const data: Partial<JournalStrategy> = {};
  if (opts.label) data.label = opts.label;
  else if (opts.count && found.label === "para-intentar") data.label = "util";
  const increment = opts.count ? 1 : data.label ? usefulBonus(found.label, data.label) : 0;
  if (increment) data.useCount = (found.useCount ?? 0) + increment;
  if (Object.keys(data).length === 0) return { strategy: found, created: false };
  const strategy = (await storage.updateJournalStrategy(found.id, data as any)) ?? found;
  return { strategy, created: false };
}

// Una victoria sobre un error con estrategia asignada la suma a las "Estrategias" del Journal
// (o le suma un uso si ya estaba). Devuelve el título si la creó (para el pop-up "¡Nueva
// estrategia!" del cliente), o null si ya existía.
async function addVictoryStrategyToJournal(userId: string, estrategia: string | null | undefined, skillId: string | null): Promise<string | null> {
  const result = await upsertJournalStrategy(userId, estrategia, skillId, { count: true });
  return result?.created ? result.strategy.title : null;
}

// "LLEGAR TARDE" -> "Llegar tarde".
function toSentenceCase(text: string | null | undefined): string {
  const clean = (text ?? "").trim().toLocaleLowerCase("es");
  return clean ? clean.charAt(0).toLocaleUpperCase("es") + clean.slice(1) : "";
}

// Descripción del nodo SideQuest de un error/acierto: su nombre y la estrategia escrita.
function bugNodeDescription(nombre: string, accion: string | null | undefined): string {
  const name = toSentenceCase(nombre);
  const strategy = toSentenceCase(accion);
  return strategy ? `${name} → ${strategy}` : name;
}

// Aciertos: todas sus estrategias (las del acierto y las de cualquier registro, no solo las
// victorias) quedan en la tab Estrategias del Journal. Devuelve las que se agregaron recién.
async function addAciertoStrategiesToJournal(userId: string, estrategias: Array<string | null | undefined>, skillId: string | null): Promise<string[]> {
  const added: string[] = [];
  // Escribirlas al crear/editar el acierto no cuenta como uso (eso es en los registros).
  for (const estrategia of estrategias) {
    const result = await upsertJournalStrategy(userId, estrategia, skillId, { count: false });
    if (result?.created) added.push(result.strategy.title);
  }
  return added;
}

// Avance de un libro / práctica de repetición espaciada unido a un área o quest: registra lo
// hecho como un nodo SideQuest ya confirmado. Entra en el lugar del nodo desbloqueado del árbol
// (que queda después, dependiendo del nuevo, y sigue desbloqueado); si no hay ninguno, justo
// después del último confirmado. No hace nada si el área/quest no es del usuario.
// Con pending = true el nodo nace sin confirmar (desbloqueado, y el que estaba desbloqueado
// queda bloqueado detrás): es el de una habilidad del mapa agendada en "Tareas de hoy".
async function createLoggedSideQuestNode(
  link: { areaId?: string | null; projectId?: string | null },
  userId: string,
  title: string,
  pending = false,
  description = "",
): Promise<string | null> {
  const areaId = link.areaId || undefined;
  const projectId = areaId ? undefined : (link.projectId || undefined);
  if (!areaId && !projectId) return null;

  const owner = areaId ? await storage.getArea(areaId) : await storage.getProject(projectId!);
  if (!owner || owner.userId !== userId) return null;

  const tree = (areaId ? await storage.getSkills(areaId) : await storage.getProjectSkills(projectId!))
    .filter(s => !s.parentSkillId)
    .sort((a, b) => (a.level - b.level) || ((a.levelPosition ?? 0) - (b.levelPosition ?? 0)));
  let available = tree.find(s => s.status === "available" && (s.levelPosition ?? 0) > 1);
  let anchor = available ?? [...tree].reverse().find(s => s.status === "mastered");
  // Un pendiente nuevo va después de los SideQuest pendientes que ya haya (otras habilidades
  // agendadas): quedan en fila en el orden en que se agendaron, sin que el último bloquee al anterior.
  if (pending && available) {
    const lvl = tree.filter(s => s.level === available!.level);
    let idx = lvl.findIndex(s => s.id === available!.id);
    while (idx < lvl.length && lvl[idx].isSideQuest === 1 && lvl[idx].status !== "mastered") idx++;
    if (idx < lvl.length) { available = lvl[idx]; anchor = available; }
    else { anchor = lvl[lvl.length - 1]; available = undefined; }
  }
  if (!anchor) return null;

  const level = anchor.level;
  const skill = await storage.createSkill({
    ...(areaId ? { areaId } : { projectId }),
    title,
    description,
    status: pending ? "available" : "mastered",
    x: anchor.x,
    y: anchor.y,
    dependencies: available ? (Array.isArray(available.dependencies) ? available.dependencies : []) : [anchor.id],
    level,
    levelPosition: (anchor.levelPosition ?? 1) + (available ? 0 : 1),
    isFinalNode: 0,
    manualLock: 0,
    isSideQuest: 1,
  });
  if (!pending) await storage.updateSkill(skill.id, { completedAt: new Date() });
  if (available) await storage.updateSkill(available.id, { dependencies: [skill.id] });

  // Renumera el nivel con el nuevo en su lugar (mismo criterio que POST /api/skills).
  const siblings = tree.filter(s => s.level === level);
  const insertAt = siblings.findIndex(s => s.id === anchor.id) + (available ? 0 : 1);
  const ordered = [...siblings.slice(0, insertAt), skill, ...siblings.slice(insertAt)];
  for (let i = 0; i < ordered.length; i++) {
    if (ordered[i].levelPosition !== i + 1) await storage.updateSkill(ordered[i].id, { levelPosition: i + 1 });
  }
  await storage.recalculateYCoordinates({ areaId, projectId });
  await storage.recalculateAvailableStatus(level, { areaId, projectId, ...(pending ? {} : { excludeSkillId: skill.id }) });
  return skill.id;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  app.use(cookieParser());
  app.use(sessionMiddleware);
  
  // Auth routes
  app.post("/api/login", async (req, res) => {
    try {
      const { username, password } = req.body;
      
      if (!username || typeof username !== "string" || username.trim().length === 0) {
        res.status(400).json({ message: "Nombre de usuario requerido" });
        return;
      }
      
      if (!password || typeof password !== "string" || password.length === 0) {
        res.status(400).json({ message: "Contraseña requerida" });
        return;
      }
      
      const trimmedUsername = username.trim().toLowerCase();
      
      let user = await storage.getUserByUsername(trimmedUsername);
      if (!user) {
        // New user - create with password
        user = await storage.createUser(trimmedUsername, password);
      } else {
        // Existing user - check if they have password
        if (!user.password) {
          // User exists but has no password - set one now
          const updatedUser = await storage.setUserPassword(user.id, password);
          if (!updatedUser) {
            res.status(500).json({ message: "Error al actualizar contraseña" });
            return;
          }
          user = updatedUser;
        } else {
          // Verify password
          const verifiedUser = await storage.verifyUserPassword(trimmedUsername, password);
          if (!verifiedUser) {
            res.status(401).json({ message: "Contraseña incorrecta" });
            return;
          }
          user = verifiedUser;
        }
      }

      if (!user) {
        res.status(500).json({ message: "Error al crear usuario" });
        return;
      }
      
      // Create example area for users with no areas/projects
      const userAreas = await storage.getAreas(user.id);
      const userProjects = await storage.getProjects(user.id);
      if (userAreas.length === 0 && userProjects.length === 0) {
          // Create example area
          const exampleArea = await storage.createArea({
            id: crypto.randomUUID(),
            name: "Ejemplo: Guitarra",
            icon: "Music",
            color: "#3B82F6",
            description: "Esta es un área de ejemplo. Mantén presionado para ver opciones.",
            userId: user.id,
          });
          
          // Generate the first level with 6 skills
          await storage.generateLevelWithSkills(exampleArea.id, 1, 100);
          
          // Update the first few skills with example content
          const exampleSkills = await storage.getSkills(exampleArea.id);
          const sortedSkills = exampleSkills.sort((a, b) => a.y - b.y);
          
          // First skill is already "inicio" and mastered
          // Update second skill to be available with example content
          if (sortedSkills[1]) {
            await storage.updateSkill(sortedSkills[1].id, {
              title: "Acordes Básicos",
              description: "Aprende C, D, E, G, A. ¡Haz clic en el título para ver subtareas!",
              status: "available",
            });
            
            // Create subtasks for "Acordes Básicos"
            const gSub1 = await storage.createSkill({ parentSkillId: sortedSkills[1].id, title: "inicio", description: "", status: "mastered", x: 50, y: 100, dependencies: [], level: 1, levelPosition: 1 });
            const gSub2 = await storage.createSkill({ parentSkillId: sortedSkills[1].id, title: "Acorde C", description: "Practica el acorde de Do mayor", status: "available", x: 50, y: 250, dependencies: [gSub1.id], level: 1, levelPosition: 2 });
            const gSub3 = await storage.createSkill({ parentSkillId: sortedSkills[1].id, title: "Acorde G", description: "Practica el acorde de Sol mayor", status: "locked", x: 50, y: 400, dependencies: [gSub2.id], level: 1, levelPosition: 3 });
            await storage.createSkill({ parentSkillId: sortedSkills[1].id, title: "Acorde D", description: "Practica el acorde de Re mayor", status: "locked", x: 50, y: 550, dependencies: [gSub3.id], level: 1, levelPosition: 4 });
          }
          
          // Update third skill with example content
          if (sortedSkills[2]) {
            await storage.updateSkill(sortedSkills[2].id, {
              title: "Ritmo 4/4",
              description: "Rasgueo básico. Se desbloquea al completar el anterior.",
            });
          }
          
          // Update fourth skill
          if (sortedSkills[3]) {
            await storage.updateSkill(sortedSkills[3].id, {
              title: "Cambios de Acordes",
              description: "Practica transiciones fluidas entre acordes.",
            });
          }
          
          // Update fifth skill
          if (sortedSkills[4]) {
            await storage.updateSkill(sortedSkills[4].id, {
              title: "Primera Canción",
              description: "Toca tu primera canción completa.",
            });
          }
          
          // Create example project (trip)
          const exampleProject = await storage.createProject({
            id: crypto.randomUUID(),
            name: "Ejemplo: Viaje a Barcelona",
            icon: "Camera",
            description: "Un proyecto tiene fecha de fin. ¡Planifica tu próximo viaje!",
            userId: user.id,
          });
          
          // Generate the first level with skills
          await storage.generateProjectLevelWithSkills(exampleProject.id, 1, 100);
          
          // Update project skills with travel content
          const projectSkills = await storage.getProjectSkills(exampleProject.id);
          const sortedProjectSkills = projectSkills.sort((a, b) => a.y - b.y);
          
          if (sortedProjectSkills[1]) {
            await storage.updateSkill(sortedProjectSkills[1].id, {
              title: "Elegir fechas",
              description: "Define cuándo quieres viajar y cuántos días.",
              status: "available",
            });
          }
          
          if (sortedProjectSkills[2]) {
            await storage.updateSkill(sortedProjectSkills[2].id, {
              title: "Reservar vuelo",
              description: "Busca y compara precios. ¡Haz clic en el título para ver subtareas!",
            });
            
            // Create subtasks for "Reservar vuelo"
            const tSub1 = await storage.createSkill({ parentSkillId: sortedProjectSkills[2].id, title: "inicio", description: "", status: "mastered", x: 50, y: 100, dependencies: [], level: 1, levelPosition: 1 });
            const tSub2 = await storage.createSkill({ parentSkillId: sortedProjectSkills[2].id, title: "Comparar precios", description: "Usa Skyscanner, Google Flights, etc.", status: "available", x: 50, y: 250, dependencies: [tSub1.id], level: 1, levelPosition: 2 });
            const tSub3 = await storage.createSkill({ parentSkillId: sortedProjectSkills[2].id, title: "Elegir horarios", description: "Decide el mejor horario de vuelo", status: "locked", x: 50, y: 400, dependencies: [tSub2.id], level: 1, levelPosition: 3 });
            await storage.createSkill({ parentSkillId: sortedProjectSkills[2].id, title: "Completar reserva", description: "Finaliza la compra del vuelo", status: "locked", x: 50, y: 550, dependencies: [tSub3.id], level: 1, levelPosition: 4 });
          }
          
          if (sortedProjectSkills[3]) {
            await storage.updateSkill(sortedProjectSkills[3].id, {
              title: "Reservar hotel",
              description: "Encuentra alojamiento en la zona que prefieras.",
            });
          }
          
          if (sortedProjectSkills[4]) {
            await storage.updateSkill(sortedProjectSkills[4].id, {
              title: "Armar itinerario",
              description: "Planifica qué lugares visitar cada día.",
            });
          }
          
          // Create example journal entries (gamified but realistic)
          await storage.createJournalCharacter({
            userId: user.id,
            name: "MAMÁ",
            action: "",
            description: "NPC aliado. Siempre tiene items de curación disponibles. Misión secundaria: llamarla una vez por semana."
          });
          
          await storage.createJournalPlace({
            userId: user.id,
            name: "CAFÉ DE LA ESQUINA",
            action: "",
            description: "Zona segura. Ideal para farmear concentración. El café con leche otorga +20 energía por 2 horas."
          });
          
          await storage.createJournalShadow({
            userId: user.id,
            name: "PROCRASTINACIÓN",
            action: "",
            description: "Boss recurrente. Aparece cuando hay deadlines cerca. Debilidad: dividir tareas en pasos pequeños. Drop rate de culpa: 80%."
          });
      }
      
      const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
      const session = await storage.createSession(user.id, expiresAt);
      
      res.cookie(SESSION_COOKIE_NAME, session.id, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: SESSION_DURATION_MS,
      });
      
      res.json({ user: { id: user.id, username: user.username } });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });
  
  app.post("/api/logout", async (req, res) => {
    const sessionId = req.cookies?.[SESSION_COOKIE_NAME];
    if (sessionId) {
      await storage.deleteSession(sessionId);
    }
    res.clearCookie(SESSION_COOKIE_NAME);
    res.json({ message: "Sesión cerrada" });
  });
  
  app.get("/api/me", async (req, res) => {
    if (!req.userId) {
      res.json({ user: null });
      return;
    }
    
    const user = await storage.getUserById(req.userId);
    if (!user) {
      res.json({ user: null });
      return;
    }
    
    res.json({ 
      user: { 
        id: user.id, 
        username: user.username,
        profileMission: user.profileMission || "",
        profileValues: user.profileValues || "",
        profileLikes: user.profileLikes || "",
        profileAbout: user.profileAbout || ""
      } 
    });
  });

  app.put("/api/profile", requireAuth, async (req, res) => {
    try {
      const { profileMission, profileValues, profileLikes, profileAbout } = req.body;
      const updatedUser = await storage.updateUserProfile(req.userId!, {
        profileMission,
        profileValues,
        profileLikes,
        profileAbout
      });
      if (!updatedUser) {
        res.status(404).json({ message: "Usuario no encontrado" });
        return;
      }
      res.json({ 
        user: { 
          id: updatedUser.id, 
          username: updatedUser.username,
          profileMission: updatedUser.profileMission || "",
          profileValues: updatedUser.profileValues || "",
          profileLikes: updatedUser.profileLikes || "",
          profileAbout: updatedUser.profileAbout || ""
        } 
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });
  
  // Orden manual del Progress Tracker / menú de áreas, compartido entre dispositivos.
  app.get("/api/tracker-order", requireAuth, async (req, res) => {
    try {
      const user = await storage.getUserById(req.userId!);
      res.json({ order: Array.isArray(user?.trackerOrder) ? user.trackerOrder : [] });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/tracker-order", requireAuth, async (req, res) => {
    try {
      const { order } = req.body;
      if (!Array.isArray(order) || !order.every((key) => typeof key === "string")) {
        res.status(400).json({ message: "order debe ser un array de strings" });
        return;
      }
      const updatedUser = await storage.updateUserTrackerOrder(req.userId!, order);
      if (!updatedUser) {
        res.status(404).json({ message: "Usuario no encontrado" });
        return;
      }
      res.json({ order: updatedUser.trackerOrder ?? [] });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Mapa de habilidades radial, compartido entre dispositivos (antes vivía solo en localStorage).
  app.get("/api/radar-maps", requireAuth, async (req, res) => {
    try {
      const user = await storage.getUserById(req.userId!);
      res.json({ data: user?.radarMaps ?? null });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/radar-maps", requireAuth, async (req, res) => {
    try {
      const { data } = req.body;
      if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.areas)) {
        res.status(400).json({ message: "data debe ser un objeto con un array areas" });
        return;
      }
      const updatedUser = await storage.updateUserRadarMaps(req.userId!, data);
      if (!updatedUser) {
        res.status(404).json({ message: "Usuario no encontrado" });
        return;
      }
      res.json({ ok: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Un subskill logrado en el mapa de habilidades se registra como nodo SideQuest confirmado en el
  // skill tree del área con el mismo nombre que la zona del mapa.
  app.post("/api/radar-maps/side-quest", requireAuth, async (req, res) => {
    try {
      const area = typeof req.body?.area === "string" ? req.body.area : "";
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      if (!area.trim() || !title) {
        res.status(400).json({ message: "area y title son obligatorios" });
        return;
      }
      // Habilidad que estaba agendada (taskId = su tarea): desbloquearla en el mapa confirma su
      // nodo SideQuest pendiente y su tarea, en vez de crear otro nodo.
      const task = typeof req.body?.taskId === "string" ? await storage.getManualTodayTask(req.body.taskId) : undefined;
      const ownTask = task && task.userId === req.userId ? task : undefined;
      const result = await logRadarSideQuest(
        req.userId!, area, title, description,
        ownTask?.linkedSkillId ? { confirmId: ownTask.linkedSkillId } : "create",
      );
      if (ownTask && ownTask.done !== 1) await storage.updateManualTodayTask(ownTask.id, { done: 1 });
      if (!result) {
        res.status(404).json({ message: "Área no encontrada" });
        return;
      }
      res.json({ ok: true, power: result.power, areaId: result.areaId, nodeId: result.nodeId });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Actividad del mapa completada (done = 1): queda como nodo SideQuest confirmado en el área con
  // el nombre de la zona (sin poder: es un paso hacia la habilidad, no la habilidad) y como tarea
  // hecha en "Tareas de hoy" del día `date`. Si estaba agendada (taskId) se usa esa tarea (pasa a
  // ese día) y su nodo pendiente; si no, se crean. done = 0 ("Volver a bloquear") desconfirma la
  // tarea y su nodo. Devuelve la tarea: el mapa guarda su id en la actividad (x.t).
  app.post("/api/radar-maps/activity", requireAuth, async (req, res) => {
    try {
      const area = typeof req.body?.area === "string" ? req.body.area : "";
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const date = typeof req.body?.date === "string" ? req.body.date : "";
      const done = req.body?.done === 0 ? 0 : 1;
      const found = typeof req.body?.taskId === "string" ? await storage.getManualTodayTask(req.body.taskId) : undefined;
      const task = found && found.userId === req.userId ? found : undefined;
      if (done === 0) {
        if (!task) { res.status(404).json({ message: "Tarea no encontrada" }); return; }
        const node = task.linkedSkillId ? await storage.getSkill(task.linkedSkillId) : undefined;
        if (node?.areaId && node.isSideQuest === 1 && node.status === "mastered") {
          await storage.updateSkill(node.id, { status: "available", completedAt: null });
          await storage.recalculateAvailableStatus(node.level, { areaId: node.areaId });
        }
        res.json(task.done === 0 ? task : await storage.updateManualTodayTask(task.id, { done: 0 }));
        return;
      }
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        res.status(400).json({ message: "title y date (YYYY-MM-DD) son obligatorios" });
        return;
      }
      const match = area.trim() ? await findAreaByName(req.userId!, area) : undefined;
      const pending = task?.linkedSkillId ? await storage.getSkill(task.linkedSkillId) : undefined;
      let nodeId: string | null = null;
      if (pending && (!match || pending.areaId === match.id)) {
        nodeId = pending.id;
        if (pending.status !== "mastered") {
          await storage.updateSkill(pending.id, { status: "mastered", completedAt: new Date() });
          await storage.recalculateAvailableStatus(pending.level, { areaId: pending.areaId! });
        }
      } else if (match) {
        nodeId = await createLoggedSideQuestNode({ areaId: match.id }, req.userId!, title);
      }
      // nodeCreated: false avisa al mapa que la actividad quedó solo como tarea (sin área con el
      // nombre de la zona, p. ej. si el área se renombró, no hay dónde crear el SideQuest).
      if (task) {
        if (task.date !== date) await storage.deleteTodayTaskSlot(req.userId!, task.date, "manual", task.id);
        const updated = await storage.updateManualTodayTask(task.id, {
          done: 1,
          date,
          ...(nodeId && nodeId !== task.linkedSkillId ? { linkedSkillId: nodeId } : {}),
        });
        res.json({ ...updated, nodeCreated: !!nodeId });
        return;
      }
      const created = await storage.createManualTodayTask({
        userId: req.userId!,
        date,
        title,
        kind: "task",
        done: 1,
        ...(match && nodeId ? { linkedKind: "area" as const, linkedParentId: match.id, linkedSkillId: nodeId } : {}),
      });
      res.status(201).json({ ...created, nodeCreated: !!nodeId });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Agendar una habilidad del mapa en "Tareas de hoy": crea la tarea del día elegido y, si la
  // zona del mapa es un área del skill tree, un nodo SideQuest pendiente en el lugar del nodo
  // desbloqueado de esa área, vinculado a la tarea (confirmar la tarea confirma el nodo, igual
  // que los eventos con área). Sin área que coincida, queda como tarea suelta.
  app.post("/api/radar-maps/schedule", requireAuth, async (req, res) => {
    try {
      const area = typeof req.body?.area === "string" ? req.body.area : "";
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const date = typeof req.body?.date === "string" ? req.body.date : "";
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        res.status(400).json({ message: "title y date (YYYY-MM-DD) son obligatorios" });
        return;
      }
      // Ya agendada y sin confirmar: se mueve esa tarea (con su nodo) al día nuevo.
      const previous = typeof req.body?.replaceTaskId === "string" ? await storage.getManualTodayTask(req.body.replaceTaskId) : undefined;
      if (previous && previous.userId === req.userId && previous.done !== 1) {
        if (previous.date === date) { res.json(previous); return; }
        const moved = await storage.updateManualTodayTask(previous.id, { date });
        await storage.deleteTodayTaskSlot(req.userId!, previous.date, "manual", previous.id);
        res.json(moved);
        return;
      }
      const match = area.trim() ? await findAreaByName(req.userId!, area) : undefined;
      const nodeId = match ? await createLoggedSideQuestNode({ areaId: match.id }, req.userId!, title, true) : null;
      const task = await storage.createManualTodayTask({
        userId: req.userId!,
        date,
        title,
        kind: "task",
        done: 0,
        ...(match && nodeId ? { linkedKind: "area" as const, linkedParentId: match.id, linkedSkillId: nodeId } : {}),
      });
      res.status(201).json(task);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Areas (protected)
  app.get("/api/areas", requireAuth, async (req, res) => {
    try {
      // Prevent HTTP caching to ensure fresh data
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');

      // Release any "Próximos" areas whose scheduled unlock moment has passed.
      await storage.activateDueUpcomingAreas(req.userId!);

      const areas = await storage.getAreas(req.userId!);
      const areasWithSkills = await Promise.all(
        areas.map(async (area) => {
          const skills = await storage.getSkills(area.id);
          return { ...area, skills };
        })
      );
      res.json(areasWithSkills);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/areas", requireAuth, async (req, res) => {
    try {
      const areaData = { ...req.body, userId: req.userId };
      const validatedArea = insertAreaSchema.parse(areaData);
      const area = await storage.createArea(validatedArea);
      
      // Automatically create levels 1-4 for new areas
      console.log(`[POST /api/areas] Creating levels 1-4 for new area: ${area.id}`);
      let startY = 100;
      let lastCreatedArea = area;
      
      for (let level = 1; level <= 4; level++) {
        try {
          const { updatedArea, createdSkills } = await storage.generateLevelWithSkills(area.id, level, startY);
          lastCreatedArea = updatedArea;
          console.log(`[POST /api/areas] ✓ Created level ${level} with ${createdSkills.length} skills`);
          
          // Calculate next startY position
          if (createdSkills.length > 0) {
            const lastSkill = createdSkills.reduce((max, s) => s.y > max.y ? s : max, createdSkills[0]);
            startY = lastSkill.y + 150;
          }
        } catch (levelError) {
          console.error(`[POST /api/areas] Error creating level ${level}:`, levelError);
          // Continue to next level even if one fails
        }
      }
      
      // Update area: unlockedLevel=1 (visible), nextLevelToAssign=5 (next to create)
      const finalArea = await storage.updateArea(area.id, {
        unlockedLevel: 1,
        nextLevelToAssign: 5
      });
      
      // Get all skills for the response
      const allSkills = await storage.getSkills(area.id);
      console.log(`[POST /api/areas] ✓ Area created with ${allSkills.length} total skills (4 levels × 6 nodes)`);
      res.status(201).json({ ...finalArea, skills: allSkills });
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/areas/:id", requireAuth, async (req, res) => {
    try {
      console.log('[PATCH areas] received body:', req.body);
      const existingArea = await storage.getArea(req.params.id);
      if (!existingArea) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta área" });
        return;
      }
      const area = await storage.updateArea(req.params.id, req.body);
      // El mapa de habilidades vincula cada zona con su área por nombre: si el área se renombra,
      // la zona pasa a llamarse igual (si no, sus SideQuests y tareas dejan de encontrar el área).
      if (typeof req.body?.name === "string" && req.body.name.trim() && req.body.name.trim() !== existingArea.name.trim()) {
        await renameRadarZone(req.userId!, existingArea.name, req.body.name.trim());
      }
      res.json(area);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/areas/:id/xp", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const { delta } = req.body;

      if (typeof delta !== "number") {
        res.status(400).json({ error: "delta must be a number" });
        return;
      }

      const existingArea = await storage.getArea(id);
      if (!existingArea) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta área" });
        return;
      }

      await storage.addAreaXp(id, delta);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/areas/:id", requireAuth, async (req, res) => {
    try {
      const existingArea = await storage.getArea(req.params.id);
      if (!existingArea) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta área" });
        return;
      }
      await storage.deleteArea(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/areas/archived", requireAuth, async (req, res) => {
    try {
      const archivedAreas = await storage.getArchivedAreas(req.userId!);
      const areasWithSkills = await Promise.all(
        archivedAreas.map(async (area) => {
          const skills = await storage.getSkills(area.id);
          return { ...area, skills };
        })
      );
      res.json(areasWithSkills);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/areas/:id/archive", requireAuth, async (req, res) => {
    try {
      const existingArea = await storage.getArea(req.params.id);
      if (!existingArea) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para archivar esta área" });
        return;
      }
      const area = await storage.archiveArea(req.params.id);
      res.json(area);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/areas/:id/mark-completion-star", requireAuth, async (req, res) => {
    try {
      const existingArea = await storage.getArea(req.params.id);
      if (!existingArea) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta área" });
        return;
      }
      await storage.markAreaSkillsCompletionStar(req.params.id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/areas/:id/unarchive", requireAuth, async (req, res) => {
    try {
      const existingArea = await storage.getArea(req.params.id);
      if (!existingArea) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para desarchivar esta área" });
        return;
      }
      
      const area = await storage.unarchiveArea(req.params.id);
      
      // Generate staged levels (N+1, N+2, N+3) after unarchiving
      if (area && area.unlockedLevel) {
        const baseLevel = area.unlockedLevel;
        const stagedLevels = [baseLevel + 1, baseLevel + 2, baseLevel + 3];
        
        for (const level of stagedLevels) {
          try {
            // Check if level already exists
            const existingSkills = await storage.getSkills(req.params.id);
            const hasLevel = existingSkills.some(s => s.level === level);
            
            if (!hasLevel) {
              // Generate the level
              let startY = 100;
              if (existingSkills.length > 0) {
                const lastSkill = existingSkills.reduce((max, s) => s.y > max.y ? s : max, existingSkills[0]);
                startY = lastSkill.y + 150;
              }
              
              await storage.generateLevelWithSkills(req.params.id, level, startY);
              console.log(`[unarchive-area] Generated staged level ${level}`);
            }
          } catch (error) {
            console.error(`[unarchive-area] Error generating level ${level}:`, error);
            // Continue with next level even if one fails
          }
        }
      }
      
      res.json(area);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/areas/:id/toggle-end-of-area", requireAuth, async (req, res) => {
    try {
      const { isActive } = req.body; // true to activate (end area), false to deactivate
      const areaId = req.params.id;

      const existingArea = await storage.getArea(areaId);
      if (!existingArea) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta área" });
        return;
      }

      if (isActive) {
        // Activate: set endOfAreaLevel = unlockedLevel, delete staged levels
        const unlockedLevel = existingArea.unlockedLevel;
        
        // Delete all skills in levels > unlockedLevel
        const scheduledForDeletion = await storage.getSkills(areaId);
        const skillsToDelete = scheduledForDeletion.filter(s => s.level > unlockedLevel);
        
        for (const skill of skillsToDelete) {
          await storage.deleteSkill(skill.id);
        }
        
        // Update area: set endOfAreaLevel
        const updatedArea = await storage.updateArea(areaId, { endOfAreaLevel: unlockedLevel });
        res.json(updatedArea);
      } else {
        // Deactivate: set endOfAreaLevel = null, generate 3 new levels
        const currentUnlockedLevel = existingArea.unlockedLevel;
        
        // Generate 3 new levels (currentUnlockedLevel+1, +2, +3)
        let startY = 100;
        const allSkills = await storage.getSkills(areaId);
        if (allSkills.length > 0) {
          const lastSkill = allSkills.reduce((max, s) => s.y > max.y ? s : max, allSkills[0]);
          startY = lastSkill.y + 150;
        }
        
        for (let i = 1; i <= 3; i++) {
          const newLevel = currentUnlockedLevel + i;
          try {
            await storage.generateLevelWithSkills(areaId, newLevel, startY);
            // Update startY for next level
            const updatedSkills = await storage.getSkills(areaId);
            const newLevelSkills = updatedSkills.filter(s => s.level === newLevel);
            if (newLevelSkills.length > 0) {
              const lastSkill = newLevelSkills.reduce((max, s) => s.y > max.y ? s : max, newLevelSkills[0]);
              startY = lastSkill.y + 150;
            }
          } catch (levelError) {
            console.error(`Error generating level ${newLevel}:`, levelError);
          }
        }
        
        // Update area: clear endOfAreaLevel
        const updatedArea = await storage.updateArea(areaId, { endOfAreaLevel: null });
        const areaWithSkills = await storage.getSkills(areaId);
        res.json({ ...updatedArea, skills: areaWithSkills });
      }
    } catch (error: any) {
      console.error("Error toggling end-of-area:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Recalculate final nodes for a specific level (called after duplication)
  app.post("/api/areas/:id/recalculate-level-final-nodes", requireAuth, async (req, res) => {
    try {
      const { level } = req.body;
      const areaId = req.params.id;
      
      if (!level || typeof level !== "number") {
        res.status(400).json({ message: "level is required and must be a number" });
        return;
      }

      const area = await storage.getArea(areaId);
      if (!area) {
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (area.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta área" });
        return;
      }

      await storage.recalculateFinalNodes(level, { areaId });
      
      const updatedSkills = await storage.getSkills(areaId);
      res.json({ message: "Final nodes recalculated", skills: updatedSkills });
    } catch (error: any) {
      console.error("Error recalculating final nodes:", error);
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/projects/:id/recalculate-level-final-nodes", requireAuth, async (req, res) => {
    try {
      const { level } = req.body;
      const projectId = req.params.id;
      
      if (!level || typeof level !== "number") {
        res.status(400).json({ message: "level is required and must be a number" });
        return;
      }

      const project = await storage.getProject(projectId);
      if (!project) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (project.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este proyecto" });
        return;
      }

      await storage.recalculateFinalNodes(level, { projectId });
      
      const updatedSkills = await storage.getProjectSkills(projectId);
      res.json({ message: "Final nodes recalculated", skills: updatedSkills });
    } catch (error: any) {
      console.error("Error recalculating final nodes:", error);
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/sub-skills/:id/recalculate-level-final-nodes", requireAuth, async (req, res) => {
    try {
      const { level } = req.body;
      const parentSkillId = req.params.id;
      
      if (!level || typeof level !== "number") {
        res.status(400).json({ message: "level is required and must be a number" });
        return;
      }

      const parentSkill = await storage.getSkill(parentSkillId);
      if (!parentSkill) {
        res.status(404).json({ message: "Parent skill not found" });
        return;
      }

      // Verify ownership
      const isOwner = await verifySkillOwnership(parentSkill, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para modificar estos sub-skills" });
        return;
      }

      await storage.recalculateFinalNodes(level, { parentSkillId });
      
      const updatedSkills = await storage.getSubSkills(parentSkillId);
      res.json({ message: "Final nodes recalculated", skills: updatedSkills });
    } catch (error: any) {
      console.error("Error recalculating final nodes:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Skills (protected)
  app.post("/api/skills", requireAuth, async (req, res) => {
    try {
      const validatedSkill = insertSkillSchema.parse(req.body);
      const skillLevel = validatedSkill.level ?? 1;
      
      // Check if this is an "add below" operation (client provides levelPosition)
      const isManualInsertion = validatedSkill.levelPosition !== undefined;
      
      if (!validatedSkill.areaId && !validatedSkill.projectId && !validatedSkill.parentSkillId) {
        res.status(400).json({ message: "areaId, projectId, or parentSkillId is required" });
        return;
      }
      
      // Verify ownership of parent resource using recursive check
      const isOwner = await verifySkillOwnership({
        areaId: validatedSkill.areaId || null,
        projectId: validatedSkill.projectId || null,
        parentSkillId: validatedSkill.parentSkillId || null
      }, req.userId!);
      
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para agregar skills a este recurso" });
        return;
      }
      
      // Only enforce 5-node limit for automatic additions, not manual insertions
      if (!isManualInsertion) {
        let currentCount = 0;
        if (validatedSkill.areaId) {
          currentCount = await storage.countSkillsInLevel(validatedSkill.areaId, skillLevel);
        } else if (validatedSkill.projectId) {
          currentCount = await storage.countProjectSkillsInLevel(validatedSkill.projectId, skillLevel);
        } else if (validatedSkill.parentSkillId) {
          currentCount = await storage.countSubSkillsInLevel(validatedSkill.parentSkillId, skillLevel);
        }
        
        if (currentCount >= 6) {
          res.status(400).json({ message: "Este nivel ya tiene 6 nodos. Completa el nodo final para desbloquear el siguiente nivel." });
          return;
        }
        
        const levelPosition = currentCount + 1;
        
        // First node of level is always mastered with empty title
        let enforcedStatus: string;
        let enforcedTitle: string;
        
        if (levelPosition === 1) {
          enforcedStatus = "mastered";
          enforcedTitle = "";
        } else {
          enforcedStatus = "locked";
          // Standby name shown until the user names this step
          enforcedTitle = validatedSkill.title && validatedSkill.title.trim() !== ''
            ? validatedSkill.title
            : "Asigná un paso";
        }
        
        const enforcedManualLock = levelPosition > 1 ? 0 : (validatedSkill.manualLock || 0);
        
        const skillWithPosition = {
          ...validatedSkill,
          level: skillLevel,
          levelPosition,
          isFinalNode: 0 as 0 | 1,
          status: enforcedStatus,
          title: enforcedTitle,
          manualLock: enforcedManualLock as 0 | 1,
        };
        
        const skill = await storage.createSkill(skillWithPosition);
        
        // Recalculate Y coordinates for all nodes in the area/project/parent
        await storage.recalculateYCoordinates({
          areaId: validatedSkill.areaId || undefined,
          projectId: validatedSkill.projectId || undefined,
          parentSkillId: validatedSkill.parentSkillId || undefined,
        });
        
        // Recalculate available statuses per Rule 1 (new node always locked, existing available unchanged)
        await storage.recalculateAvailableStatus(skillLevel, {
          areaId: validatedSkill.areaId || undefined,
          projectId: validatedSkill.projectId || undefined,
          parentSkillId: validatedSkill.parentSkillId || undefined,
        });
        
        res.status(201).json(skill);
      } else {
        // Manual insertion - use client-provided values but enforce first node rules
        let finalTitle = validatedSkill.title;
        let finalStatus = validatedSkill.status;

        // If this is the first node in the level AND not a locked node, make it mastered with empty title
        // Locked nodes should preserve their status and title from user input
        if (validatedSkill.levelPosition === 1 && validatedSkill.status !== "locked") {
          finalStatus = "mastered";
          finalTitle = "";
        } else if (validatedSkill.levelPosition && validatedSkill.levelPosition > 1 && validatedSkill.status === "locked") {
          // Check if there's already an available node in this level
          // If not, the first non-mastered node should be available
          let existingSkills: typeof validatedSkill[] = [];
          if (validatedSkill.areaId) {
            existingSkills = await storage.getSkills(validatedSkill.areaId);
          } else if (validatedSkill.projectId) {
            existingSkills = await storage.getProjectSkills(validatedSkill.projectId);
          } else if (validatedSkill.parentSkillId) {
            existingSkills = await storage.getSubSkills(validatedSkill.parentSkillId);
          }
          
          const skillsInLevel = existingSkills.filter(s => s.level === skillLevel);
          const hasAvailableNode = skillsInLevel.some(s => s.status === "available");
          
          // If no available node exists, make this one available
          if (!hasAvailableNode) {
            finalStatus = "available";
          }
        }
        
        // Standby name shown until the user names this step
        const finalTitleWithDefault = finalTitle && finalTitle.trim() !== ''
          ? finalTitle
          : "Asigná un paso";

        const skillWithLevel = {
          ...validatedSkill,
          level: skillLevel,
          title: finalTitleWithDefault,
          status: finalStatus,
        };
        
        const skill = await storage.createSkill(skillWithLevel);

        // The server owns levelPosition: the client shifts siblings from its local
        // state before posting, and if that state was stale (or a shift PATCH failed)
        // two nodes end up sharing a slot and render on top of each other. Rebuild
        // the level's order here - new node at the requested slot, everyone else in
        // their existing order - and renumber 1..n so positions are always unique.
        const levelSiblings = (validatedSkill.areaId
          ? await storage.getSkills(validatedSkill.areaId)
          : validatedSkill.projectId
            ? await storage.getProjectSkills(validatedSkill.projectId)
            : await storage.getSubSkills(validatedSkill.parentSkillId!))
          .filter(s => s.level === skillLevel && s.id !== skill.id)
          .sort((a, b) =>
            (a.levelPosition ?? 0) - (b.levelPosition ?? 0) ||
            a.y - b.y ||
            a.id.localeCompare(b.id)
          );
        const insertIndex = Math.min(
          Math.max((validatedSkill.levelPosition ?? 1) - 1, 0),
          levelSiblings.length
        );
        const orderedLevel = [
          ...levelSiblings.slice(0, insertIndex),
          skill,
          ...levelSiblings.slice(insertIndex),
        ];
        for (let i = 0; i < orderedLevel.length; i++) {
          if (orderedLevel[i].levelPosition !== i + 1) {
            await storage.updateSkill(orderedLevel[i].id, { levelPosition: i + 1 });
          }
        }

        // Recalculate Y coordinates for all nodes in the area/project/parent
        await storage.recalculateYCoordinates({
          areaId: validatedSkill.areaId || undefined,
          projectId: validatedSkill.projectId || undefined,
          parentSkillId: validatedSkill.parentSkillId || undefined,
        });
        
        // Recalculate available statuses; when the client provided an explicit status,
        // pass excludeSkillId so the new skill's status is never overwritten by recalculation.
        // Sub-nodes are the exception: their status always follows the sub-tree order, so a new
        // one never takes the place of the unlocked sub-node that is still pending (the client's
        // status comes from a snapshot that can be stale, e.g. while that one's timer runs over).
        await storage.recalculateAvailableStatus(skillLevel, {
          areaId: validatedSkill.areaId || undefined,
          projectId: validatedSkill.projectId || undefined,
          parentSkillId: validatedSkill.parentSkillId || undefined,
          excludeSkillId: req.body.status !== undefined && !validatedSkill.parentSkillId ? skill.id : undefined,
        });

        res.status(201).json((await storage.getSkill(skill.id)) ?? skill);
      }
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/skills/:id", requireAuth, async (req, res) => {
    try {
      console.log('[PATCH /api/skills] body:', req.body, 'skillId:', req.params.id);
      
      const existingSkill = await storage.getSkill(req.params.id);
      console.log('[PATCH /api/skills] existingSkill status:', existingSkill?.status, 'title:', existingSkill?.title);
      
      if (!existingSkill) {
        res.status(404).json({ message: "Skill not found" });
        return;
      }

      // Verify ownership using recursive check through parent chain
      const isOwner = await verifySkillOwnership(existingSkill, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para modificar este skill" });
        return;
      }

      // Prevent bypassing lock system for positions 2-6
      // Only the auto-unlock system or mastering should change status of locked nodes
      // Exception: fromSubtaskCompletion bypasses this check (when subtasks are completed)
      // Structural-only patches (y, levelPosition, dependencies, x, isFinalNode — no status field)
      // must not trigger recalculateAvailableStatus so existing node statuses are preserved.
      const isStructuralOnlyPatch = !req.body.status && (
        req.body.dependencies !== undefined ||
        req.body.y !== undefined ||
        req.body.levelPosition !== undefined
      );

      if (req.body.status === "available" && existingSkill.status === "locked" && !req.body.fromSubtaskCompletion && !req.body.fromReorder) {
        // Verify the immediate predecessor (node at levelPosition - 1) is mastered
        // Hermanos del mismo árbol: el sub-árbol del padre si es un sub-nodo (si no, la
        // confirmación de un sub-nodo no encadenaba el desbloqueo/re-bloqueo del siguiente).
        let allSkills: typeof existingSkill[] = [];
        if (existingSkill.parentSkillId) {
          allSkills = await storage.getSubSkills(existingSkill.parentSkillId);
        } else if (existingSkill.areaId) {
          allSkills = await storage.getSkills(existingSkill.areaId);
        } else if (existingSkill.projectId) {
          allSkills = await storage.getProjectSkills(existingSkill.projectId);
        }
        
        // Find the immediate predecessor by levelPosition
        const predecessor = allSkills.find(s => 
          s.level === existingSkill.level && 
          s.levelPosition === (existingSkill.levelPosition ?? 0) - 1
        );
        
        // Check if predecessor exists and is mastered
        if (predecessor && predecessor.status !== "mastered") {
          res.status(400).json({ message: "No puedes desbloquear este nodo. Primero domina el nodo anterior." });
          return;
        }
      }

      // Progresión en orden dentro de un nivel: nunca puede quedar un nodo sin confirmar con
      // nodos confirmados después de él. Confirmar exige que todos los anteriores estén
      // confirmados; desconfirmar, que ninguno de los siguientes lo esté. Se valida acá (y no
      // solo en el cliente) porque hay caminos que no pasan por las guardas del árbol, como
      // los sub-nodos confirmados desde "Tareas de hoy". Los reordenamientos (fromReorder) y
      // los reseteos de un nivel entero (fromLevelReset) recalculan todos los estados del nivel
      // a la vez y quedan afuera.
      const togglingMastered =
        (req.body.status === "mastered" && existingSkill.status !== "mastered") ||
        (req.body.status !== undefined && req.body.status !== "mastered" && existingSkill.status === "mastered");
      if (togglingMastered && !req.body.fromReorder && !req.body.fromLevelReset && existingSkill.level && existingSkill.levelPosition) {
        let siblings: typeof existingSkill[] = [];
        if (existingSkill.parentSkillId) {
          siblings = await storage.getSubSkills(existingSkill.parentSkillId);
        } else if (existingSkill.areaId) {
          siblings = (await storage.getSkills(existingSkill.areaId)).filter(s => !s.parentSkillId);
        } else if (existingSkill.projectId) {
          siblings = (await storage.getProjectSkills(existingSkill.projectId)).filter(s => !s.parentSkillId);
        }
        const position = existingSkill.levelPosition;
        const sameLevel = siblings.filter(s => s.id !== existingSkill.id && s.level === existingSkill.level && s.levelPosition != null);
        if (req.body.status === "mastered") {
          if (sameLevel.some(s => s.levelPosition! < position && s.status !== "mastered")) {
            res.status(400).json({ message: "No podés confirmar este nodo: primero confirmá los nodos anteriores." });
            return;
          }
        } else if (sameLevel.some(s => s.levelPosition! > position && s.status === "mastered")) {
          res.status(400).json({ message: "No podés desconfirmar este nodo: hay nodos confirmados después de él." });
          return;
        }
      }

      // Handle XP propagation: if updating experiencePoints on a subskill, also update parent
      if (req.body.experiencePoints !== undefined && existingSkill.parentSkillId) {
        const currentXp = existingSkill.experiencePoints || 0;
        const newXp = req.body.experiencePoints;
        const xpDifference = newXp - currentXp;
        
        if (xpDifference !== 0) {
          // Get parent skill and update its XP
          const parentSkill = await storage.getSkill(existingSkill.parentSkillId);
          if (parentSkill) {
            const parentCurrentXp = parentSkill.experiencePoints || 0;
            await storage.updateSkill(existingSkill.parentSkillId, {
              experiencePoints: parentCurrentXp + xpDifference
            });
          }
        }
      }

      // Stamp completedAt when a node transitions into "mastered" (so it can be reported as
      // "done today" even when it wasn't planned for today); clear it when un-mastered.
      // A client-provided completedAt (confirming from a past day in "Tareas de hoy") records
      // the confirmation on that day instead of now; it's only honored when it's not in the future.
      const skillUpdate = { ...req.body };
      delete skillUpdate.completedAt;
      if (req.body.status === "mastered" && existingSkill.status !== "mastered") {
        const requested = req.body.completedAt ? new Date(req.body.completedAt) : null;
        skillUpdate.completedAt = requested && !isNaN(requested.getTime()) && requested.getTime() <= Date.now()
          ? requested
          : new Date();
      } else if (req.body.status === "available" && existingSkill.status === "mastered") {
        skillUpdate.completedAt = null;
      }

      const skill = await storage.updateSkill(req.params.id, skillUpdate);

      // Auto-unlock logic: when a node is mastered, unlock the next node in the same level
      if (req.body.status === "mastered" && existingSkill.level && existingSkill.levelPosition) {
        // Hermanos del mismo árbol: el sub-árbol del padre si es un sub-nodo (si no, la
        // confirmación de un sub-nodo no encadenaba el desbloqueo/re-bloqueo del siguiente).
        let allSkills: typeof existingSkill[] = [];
        if (existingSkill.parentSkillId) {
          allSkills = await storage.getSubSkills(existingSkill.parentSkillId);
        } else if (existingSkill.areaId) {
          allSkills = await storage.getSkills(existingSkill.areaId);
        } else if (existingSkill.projectId) {
          allSkills = await storage.getProjectSkills(existingSkill.projectId);
        }
        
        // Find the next node (levelPosition + 1) in the same level
        const nextNode = allSkills.find(s => 
          s.level === existingSkill.level && 
          s.levelPosition === existingSkill.levelPosition + 1
        );
        
        // If next node exists and is locked, unlock it
        if (nextNode && nextNode.status === "locked") {
          await storage.updateSkill(nextNode.id, { status: "available" });
        }
        
        // NOTE: Do NOT call recalculateAvailableStatus() here!
        // The auto-unlock sequence above is sufficient and correct.
        // Calling recalculate would cause the confirmed node to be re-locked incorrectly.
      }

      // Re-lock logic: when a node is unconfirmed (mastered → available), re-lock the next node
      if (req.body.status === "available" && existingSkill.status === "mastered" && existingSkill.level && existingSkill.levelPosition) {
        // Hermanos del mismo árbol: el sub-árbol del padre si es un sub-nodo (si no, la
        // confirmación de un sub-nodo no encadenaba el desbloqueo/re-bloqueo del siguiente).
        let allSkills: typeof existingSkill[] = [];
        if (existingSkill.parentSkillId) {
          allSkills = await storage.getSubSkills(existingSkill.parentSkillId);
        } else if (existingSkill.areaId) {
          allSkills = await storage.getSkills(existingSkill.areaId);
        } else if (existingSkill.projectId) {
          allSkills = await storage.getProjectSkills(existingSkill.projectId);
        }
        
        // Find the next node (levelPosition + 1) in the same level
        const nextNode = allSkills.find(s => 
          s.level === existingSkill.level && 
          s.levelPosition === existingSkill.levelPosition + 1
        );
        
        // If next node exists and is available (not yet confirmed), re-lock it
        if (nextNode && nextNode.status === "available") {
          await storage.updateSkill(nextNode.id, { status: "locked" });
        }

        // NEW RULE: If this is a final node (isFinalNode === 1) being unconfirmed,
        // reset the next level to its initial staged state
        if (existingSkill.isFinalNode === 1) {
          const nextLevelSkills = allSkills.filter(s => s.level === existingSkill.level + 1);
          for (const nextLevelSkill of nextLevelSkills) {
            let resetStatus: "locked" | "available" | "mastered" = "locked";
            if (nextLevelSkill.levelPosition === 1) {
              resetStatus = "mastered";
            } else if (nextLevelSkill.levelPosition === 2) {
              resetStatus = "available";
            }
            await storage.updateSkill(nextLevelSkill.id, { status: resetStatus });
          }

          // Also update the area's unlockedLevel to revert back to current level
          // (los niveles de un sub-árbol no son niveles del área/quest: ahí no se toca nada)
          if (existingSkill.parentSkillId) {
            // nada
          } else if (existingSkill.areaId) {
            await storage.updateArea(existingSkill.areaId, { unlockedLevel: existingSkill.level });
          } else if (existingSkill.projectId) {
            await storage.updateProject(existingSkill.projectId, { unlockedLevel: existingSkill.level });
          }
        }
      }
      
      // Return all skills from this level so client gets the updates (e.g., next node unlocked)
      let updatedLevelSkills: typeof skill[] = [];
      if (existingSkill.level && existingSkill.areaId) {
        const allSkills = await storage.getSkills(existingSkill.areaId);
        updatedLevelSkills = allSkills.filter(s => s.level === existingSkill.level);
      } else if (existingSkill.level && existingSkill.projectId) {
        const allSkills = await storage.getProjectSkills(existingSkill.projectId);
        updatedLevelSkills = allSkills.filter(s => s.level === existingSkill.level);
      }
      
      res.json(updatedLevelSkills.length > 0 ? updatedLevelSkills : skill);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/skills/:id", requireAuth, async (req, res) => {
    try {
      const existingSkill = await storage.getSkill(req.params.id);
      if (!existingSkill) {
        res.status(404).json({ message: "Skill not found" });
        return;
      }

      // Verify ownership using recursive check through parent chain
      const isOwner = await verifySkillOwnership(existingSkill, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para eliminar este skill" });
        return;
      }

      // Get level info and all skills in the same level BEFORE deletion
      const deletedLevel = existingSkill.level;
      const deletedStatus = existingSkill.status;
      const deletedLevelPosition = existingSkill.levelPosition;
      
      const parentInfo = {
        areaId: existingSkill.areaId || undefined,
        projectId: existingSkill.projectId || undefined,
        parentSkillId: existingSkill.parentSkillId || undefined
      };

      // Get all skills in the same level before deletion to find next/previous nodes
      let siblingSkilsBeforeDeletion: typeof existingSkill[] = [];
      if (existingSkill.areaId && !existingSkill.projectId && !existingSkill.parentSkillId) {
        siblingSkilsBeforeDeletion = await storage.getSkills(existingSkill.areaId);
      } else if (existingSkill.projectId && !existingSkill.parentSkillId) {
        siblingSkilsBeforeDeletion = await storage.getProjectSkills(existingSkill.projectId);
      } else if (existingSkill.parentSkillId) {
        siblingSkilsBeforeDeletion = await storage.getSubSkills(existingSkill.parentSkillId);
      }

      const sameLevelSiblings = siblingSkilsBeforeDeletion.filter(s => 
        s.level === deletedLevel && s.id !== req.params.id
      );

      // Rewire anything that depended on the deleted node onto its own dependencies, here
      // against current DB state - the client's snapshot can be stale when several nodes are
      // deleted back-to-back, which left nodes depending on already-deleted ones.
      const inheritedDeps: string[] = Array.isArray(existingSkill.dependencies) ? existingSkill.dependencies : [];
      for (const dependent of siblingSkilsBeforeDeletion) {
        if (dependent.id === req.params.id || !Array.isArray(dependent.dependencies) || !dependent.dependencies.includes(req.params.id)) continue;
        const rewired = Array.from(new Set([
          ...dependent.dependencies.filter((d: string) => d !== req.params.id),
          ...inheritedDeps,
        ]));
        await storage.updateSkill(dependent.id, { dependencies: rewired });
      }

      // Delete the skill
      await storage.deleteSkill(req.params.id);
      
      // Consolidate level positions to be consecutive (1, 2, 3, ... N)
      await storage.consolidateLevelPositions(deletedLevel, parentInfo);
      
      // Recalculate Y coordinates for all remaining nodes in the area/project/parent
      await storage.recalculateYCoordinates(parentInfo);
      
      // Cascading unlock logic: if deleted skill was 'available', unlock next node
      if (deletedStatus === "available") {
        // Find next node (levelPosition + 1 in same level)
        const nextNode = sameLevelSiblings.find(s => s.levelPosition === deletedLevelPosition + 1);

        if (nextNode && nextNode.status === "locked") {
          // Unlock the next node
          await storage.updateSkill(nextNode.id, { status: "available" });
        }
        // No "else if (!nextNode)" branch here on purpose: !nextNode means the deleted skill
        // was the final node of the level, and the previous node inherits that final-node
        // spot (see recalculateFinalNodes below). If that previous node was already
        // "mastered" it must STAY mastered -- it was legitimately confirmed earlier and
        // deleting the still-unconfirmed final node after it must not un-confirm it. This
        // used to force it back to "available", silently undoing confirmed progress and
        // skipping the level-up cascade the client runs for an already-mastered new final
        // node (see deleteSkill/deleteProjectSkill in skill-context.tsx).
      }
      
      // Recalculate final nodes in the affected level after deletion
      await storage.recalculateFinalNodes(deletedLevel, parentInfo);
      
      // Recalculate available statuses per Rule 3 (deleted available node, next becomes available or previous)
      await storage.recalculateAvailableStatus(deletedLevel, parentInfo);
      
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Move skill to another level (with replacement node)
  app.patch("/api/skills/:id/move", requireAuth, async (req, res) => {
    try {
      const { targetLevel, parentType, parentId } = req.body;
      
      if (!targetLevel || typeof targetLevel !== "number") {
        res.status(400).json({ message: "targetLevel is required and must be a number" });
        return;
      }
      
      if (!parentType || !["area", "project"].includes(parentType)) {
        res.status(400).json({ message: "parentType must be 'area' or 'project'" });
        return;
      }
      
      if (!parentId) {
        res.status(400).json({ message: "parentId is required" });
        return;
      }

      const existingSkill = await storage.getSkill(req.params.id);
      if (!existingSkill) {
        res.status(404).json({ message: "Skill not found" });
        return;
      }

      // Verify ownership
      const isOwner = await verifySkillOwnership(existingSkill, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para mover este skill" });
        return;
      }

      const currentLevel = existingSkill.level;
      if (targetLevel <= currentLevel) {
        res.status(400).json({ message: "Target level must be greater than current level" });
        return;
      }

      // Get all skills in the parent
      let allSkills = [];
      if (parentType === "area") {
        allSkills = await storage.getSkills(parentId);
      } else {
        allSkills = await storage.getProjectSkills(parentId);
      }

      // Calculate max level to validate target
      const maxLevel = Math.max(...allSkills.map(s => s.level), 0);
      if (targetLevel > maxLevel + 3) {
        res.status(400).json({ message: "Target level exceeds unlocked levels" });
        return;
      }

      const startY = 100;
      const endY = 600;

      // Get skills in target level
      let targetLevelSkills = allSkills.filter(s => s.level === targetLevel);
      
      // Check if target level is locked (no skills exist yet)
      if (targetLevelSkills.length === 0) {
        // Auto-generate 6 placeholders for the new level
        let createdPlaceholders: any[] = [];
        let previousSkillId: string | null = null;

        // Generate placeholder skills for the new level
        for (let position = 1; position <= 6; position++) {
          const id = crypto.randomUUID();
          const deps: string[] = previousSkillId ? [previousSkillId] : [];
          const skillData: typeof skills.$inferInsert = {
            id,
            areaId: parentType === "area" ? parentId : null,
            projectId: parentType === "project" ? parentId : null,
            title: position === 1 ? "" : "Asigná un paso",
            description: "",
            x: 50,
            y: startY + (position - 1) * 150,
            status: position === 1 ? "mastered" : "locked",
            dependencies: deps,
            level: targetLevel,
            levelPosition: position,
            isAutoComplete: position === 1 ? 1 : 0,
            isFinalNode: position === 6 ? 1 : 0,
            manualLock: 0 as 0 | 1,
          };

          const result = await db.insert(skills).values(skillData).returning();
          createdPlaceholders.push(result[0]);
          previousSkillId = id;
        }

        targetLevelSkills = createdPlaceholders;
        // Refresh allSkills
        if (parentType === "area") {
          allSkills = await storage.getSkills(parentId);
        } else {
          allSkills = await storage.getProjectSkills(parentId);
        }

        // Update area/project's nextLevelToAssign bookkeeping only. unlockedLevel must
        // NOT be touched here: this endpoint moves a skill into a future/look-ahead
        // level for editing purposes (Skill Designer), not real player progression.
        if (parentType === "area") {
          const currentArea = await storage.getArea(parentId);
          const nextLevelToAssign = Math.max(currentArea?.nextLevelToAssign ?? 0, targetLevel + 1);
          await storage.updateArea(parentId, { nextLevelToAssign });
        } else {
          const currentProject = await storage.getProject(parentId);
          const nextLevelToAssign = Math.max(currentProject?.nextLevelToAssign ?? 0, targetLevel + 1);
          await storage.updateProject(parentId, { nextLevelToAssign });
        }
      }

      // Move the skill to target level.
      const movedSkill = await storage.updateSkill(req.params.id, {
        level: targetLevel,
        status: "locked"
      });

      // Keep the target level's node count stable: the moved node takes the slot of
      // one still-default placeholder ("" / "Nodo N", locked, not the level's skeleton)
      // instead of being appended on top of all 6. E.g. moving a node into a level that
      // still has its 6 default nodes leaves it with the moved node + 5 defaults, not 7.
      // If the target level has no default placeholders left, nothing is removed and the
      // level simply grows, same as before.
      const moveRemoval = await removeOneDefaultPlaceholder(allSkills, targetLevel, req.params.id, parentType, parentId);
      allSkills = moveRemoval.allSkills;

      // Reposition remaining skills in ORIGINAL level with proportional spacing
      const originalLevelSkills = allSkills.filter(s => s.level === currentLevel);
      const remainingOriginalSkills = originalLevelSkills
        .filter(s => s.id !== req.params.id)
        .sort((a, b) => a.y - b.y);

      const repositionedSourceSkills: any[] = [];
      if (remainingOriginalSkills.length > 0) {
        const sourceSpacing = remainingOriginalSkills.length > 1 
          ? (endY - startY) / (remainingOriginalSkills.length - 1)
          : 150;

        for (let i = 0; i < remainingOriginalSkills.length; i++) {
          const skill = remainingOriginalSkills[i];
          const newPosition = i + 1;
          const newYPosition = Math.round(startY + (i * sourceSpacing));

          try {
            const updated = await storage.updateSkill(skill.id, {
              y: newYPosition,
              levelPosition: newPosition
            });
            if (updated) {
              repositionedSourceSkills.push(updated);
            }
          } catch (updateError: any) {
            console.error(`Error updating source skill ${skill.id}:`, updateError.message);
          }
        }
      }

      // Reposition ALL skills in TARGET level (including moved skill + all placeholders)
      const refreshedAllSkills = parentType === "area" 
        ? await storage.getSkills(parentId)
        : await storage.getProjectSkills(parentId);
      
      // Order by levelPosition with the moved skill dropped into the replaced placeholder's
      // slot - sorting by y would put it wherever its old-level y happens to land.
      const refreshedMovedSkill = refreshedAllSkills.find(s => s.id === req.params.id);
      const allTargetLevelSkills = refreshedMovedSkill
        ? orderWithMovedInSlot(
            refreshedAllSkills.filter(s => s.level === targetLevel && s.id !== req.params.id),
            refreshedMovedSkill,
            moveRemoval.removedPosition,
          )
        : refreshedAllSkills.filter(s => s.level === targetLevel).sort((a, b) => a.y - b.y);

      const updatedSkillIds = new Set<string>();
      if (allTargetLevelSkills.length > 0) {
        const targetSpacingFinal = allTargetLevelSkills.length > 1 
          ? (endY - startY) / (allTargetLevelSkills.length - 1)
          : 150;

        for (let i = 0; i < allTargetLevelSkills.length; i++) {
          const skill = allTargetLevelSkills[i];
          if (!skill || !skill.id) {
            console.error("Invalid skill in allTargetLevelSkills:", skill);
            continue;
          }
          
          const newPosition = i + 1;
          const newYPosition = Math.round(startY + (i * targetSpacingFinal));

          try {
            const updated = await storage.updateSkill(skill.id, {
              y: newYPosition,
              levelPosition: newPosition
            });
            if (updated) {
              updatedSkillIds.add(updated.id);
            }
          } catch (updateError: any) {
            console.error(`Error updating skill ${skill.id}:`, updateError.message);
          }
        }
      }

      // Fetch final state of target level to return ALL skills (moved skill + all placeholders)
      const finalRefreshedSkills = parentType === "area" 
        ? await storage.getSkills(parentId)
        : await storage.getProjectSkills(parentId);
      
      const repositionedTargetSkills = finalRefreshedSkills
        .filter(s => s.level === targetLevel)
        .sort((a, b) => a.levelPosition - b.levelPosition);

      // Recalculate final nodes and node statuses for both levels (since positions changed)
      const parentInfo = {
        areaId: parentType === "area" ? parentId : undefined,
        projectId: parentType === "project" ? parentId : undefined
      };
      
      await storage.recalculateFinalNodes(currentLevel, parentInfo);
      await storage.recalculateFinalNodes(targetLevel, parentInfo);
      await storage.recalculateNodeStatuses(currentLevel, parentInfo);
      await storage.recalculateNodeStatuses(targetLevel, parentInfo);
      const openedLevel = await openNextLevelIfSourceCompleted(currentLevel, parentType, parentId);

      // Fetch final updated state of both levels to include correct statuses
      const finalAllSkills = parentType === "area" 
        ? await storage.getSkills(parentId)
        : await storage.getProjectSkills(parentId);

      const finalSourceSkills = finalAllSkills
        .filter(s => s.level === currentLevel)
        .sort((a, b) => a.levelPosition - b.levelPosition);

      const finalTargetSkills = finalAllSkills
        .filter(s => s.level === targetLevel)
        .sort((a, b) => a.levelPosition - b.levelPosition);

      // Return the final repositioned moved skill
      const finalMovedSkill = finalTargetSkills.find(s => s.id === req.params.id);

      res.json({
        movedSkill: finalMovedSkill || movedSkill,
        sourceLevel: { skills: finalSourceSkills },
        targetLevel: { skills: finalTargetSkills },
        openedLevel,
      });
    } catch (error: any) {
      console.error("Error in move skill endpoint:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Change a skill's level from the Skill Designer, carrying its confirmation
  // state across the move instead of always resetting it to "locked" like
  // /move does:
  // - mastered ("completado")            -> stays mastered, lands right after
  //                                          the level's skeleton node (first
  //                                          visible position of the target
  //                                          level) - this is required to keep
  //                                          the chain invariant that no mastered
  //                                          node ever sits after a locked one
  // - available ("desbloqueado")          -> becomes locked ("bloqueado"),
  //                                          lands right after the last renamed
  //                                          node in the target level (see below)
  // - locked ("no confirmado")            -> stays locked, lands right after the
  //                                          last renamed node in the target level
  //
  // "Right after the last renamed node" means: right after the skeleton (i.e.
  // first) if the target level has no renamed nodes yet - including a level that
  // didn't exist before this move - otherwise right after the last node whose
  // title was actually customized, so it lands ahead of any untouched "Nodo N"
  // placeholders.
  app.patch("/api/skills/:id/change-level", requireAuth, async (req, res) => {
    try {
      const { targetLevel, parentType, parentId } = req.body;

      if (!targetLevel || typeof targetLevel !== "number") {
        res.status(400).json({ message: "targetLevel is required and must be a number" });
        return;
      }

      if (!parentType || !["area", "project"].includes(parentType)) {
        res.status(400).json({ message: "parentType must be 'area' or 'project'" });
        return;
      }

      if (!parentId) {
        res.status(400).json({ message: "parentId is required" });
        return;
      }

      const existingSkill = await storage.getSkill(req.params.id);
      if (!existingSkill) {
        res.status(404).json({ message: "Skill not found" });
        return;
      }

      // Verify ownership
      const isOwner = await verifySkillOwnership(existingSkill, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para mover este skill" });
        return;
      }

      const currentLevel = existingSkill.level;
      if (targetLevel === currentLevel) {
        res.status(400).json({ message: "El nodo ya está en ese nivel" });
        return;
      }

      // The skeleton node (levelPosition 1 / isAutoComplete) anchors the level
      // itself and can't be relocated independently of its level.
      if (existingSkill.isAutoComplete === 1 || existingSkill.levelPosition === 1) {
        res.status(400).json({ message: "No se puede mover el nodo base del nivel" });
        return;
      }

      let allSkills = parentType === "area"
        ? await storage.getSkills(parentId)
        : await storage.getProjectSkills(parentId);

      const maxLevel = Math.max(...allSkills.map(s => s.level), 0);
      if (targetLevel < 1 || targetLevel > maxLevel + 3) {
        res.status(400).json({ message: "Target level is out of range" });
        return;
      }

      const startY = 100; // seed value for newly-generated placeholders; recalculateYCoordinates fixes the real y below

      // Carry the confirmation state across the move: only a mastered node stays
      // mastered. Anything else (locked or the single "available" frontier node)
      // becomes locked in its new home.
      const originalStatus = existingSkill.status;
      const newStatus: "mastered" | "locked" = originalStatus === "mastered" ? "mastered" : "locked";

      // Auto-generate the target level's placeholders if it doesn't exist yet
      // (same behavior as /move, for consistency when moving into a future level).
      let targetLevelSkills = allSkills.filter(s => s.level === targetLevel);
      if (targetLevelSkills.length === 0) {
        let previousSkillId: string | null = null;
        for (let position = 1; position <= 6; position++) {
          const id = crypto.randomUUID();
          const deps: string[] = previousSkillId ? [previousSkillId] : [];
          const skillData: typeof skills.$inferInsert = {
            id,
            areaId: parentType === "area" ? parentId : null,
            projectId: parentType === "project" ? parentId : null,
            title: position === 1 ? "" : "Asigná un paso",
            description: "",
            x: 50,
            y: startY + (position - 1) * 150,
            status: position === 1 ? "mastered" : "locked",
            dependencies: deps,
            level: targetLevel,
            levelPosition: position,
            isAutoComplete: position === 1 ? 1 : 0,
            isFinalNode: position === 6 ? 1 : 0,
            manualLock: 0 as 0 | 1,
          };
          await db.insert(skills).values(skillData);
          previousSkillId = id;
        }

        if (parentType === "area") {
          const currentArea = await storage.getArea(parentId);
          const nextLevelToAssign = Math.max(currentArea?.nextLevelToAssign ?? 0, targetLevel + 1);
          await storage.updateArea(parentId, { nextLevelToAssign });
        } else {
          const currentProject = await storage.getProject(parentId);
          const nextLevelToAssign = Math.max(currentProject?.nextLevelToAssign ?? 0, targetLevel + 1);
          await storage.updateProject(parentId, { nextLevelToAssign });
        }

        allSkills = parentType === "area"
          ? await storage.getSkills(parentId)
          : await storage.getProjectSkills(parentId);
      }

      // Move the skill itself: new level + carried-over status. levelPosition/y
      // get finalized below once we know where it lands in the target level.
      await storage.updateSkill(req.params.id, { level: targetLevel, status: newStatus });

      // Keep the target level's node count stable: the moved node takes the slot of one
      // still-default placeholder ("" / "Nodo N", locked, not the skeleton) instead of
      // being appended on top of the existing set. Nothing is removed if the target
      // level has no default placeholders left.
      const changeRemoval = await removeOneDefaultPlaceholder(allSkills, targetLevel, req.params.id, parentType, parentId);
      allSkills = changeRemoval.allSkills;

      // Close the gap left in the source level. Y coordinates are recalculated
      // globally further down (recalculateYCoordinates) - here we only need
      // levelPosition to be consecutive again.
      const remainingSourceSkills = allSkills
        .filter(s => s.level === currentLevel && s.id !== req.params.id)
        .sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0));

      for (let i = 0; i < remainingSourceSkills.length; i++) {
        await storage.updateSkill(remainingSourceSkills[i].id, { levelPosition: i + 1 });
      }

      // Work out where the moved skill lands among the target level's existing nodes.
      const refreshedSkills = parentType === "area"
        ? await storage.getSkills(parentId)
        : await storage.getProjectSkills(parentId);

      const targetExisting = refreshedSkills
        .filter(s => s.level === targetLevel && s.id !== req.params.id)
        .sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0));

      const skeleton = targetExisting.find(s => s.levelPosition === 1 || s.isAutoComplete === 1);
      const rest = targetExisting
        .filter(s => s.id !== skeleton?.id)
        .sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0));

      let orderedTargetIds: string[];
      if (newStatus === "mastered") {
        // Chain invariant: a mastered node can never sit after a locked one, so a
        // confirmed node always lands right after the (always-mastered) skeleton -
        // first position of the level, ahead of everything else already there.
        orderedTargetIds = skeleton
          ? [skeleton.id, req.params.id, ...rest.map(s => s.id)]
          : [req.params.id, ...rest.map(s => s.id)];
      } else if (changeRemoval.removedPosition !== null) {
        // Not a confirmed node: it takes the exact slot of the generic placeholder it
        // replaced - the top-most one in the level.
        orderedTargetIds = orderWithMovedInSlot(targetExisting, { id: req.params.id }, changeRemoval.removedPosition)
          .map(s => s.id);
      } else {
        // No generic placeholder left to replace - land it right after the last node
        // whose title was actually customized (or right after the skeleton if the
        // level has no renamed nodes yet), ahead of any other default-named nodes.
        let lastRenamedIndex = -1;
        for (let i = 0; i < rest.length; i++) {
          if (!isDefaultPlaceholderTitle(rest[i].title)) {
            lastRenamedIndex = i;
          }
        }

        const before = rest.slice(0, lastRenamedIndex + 1);
        const after = rest.slice(lastRenamedIndex + 1);

        orderedTargetIds = skeleton
          ? [skeleton.id, ...before.map(s => s.id), req.params.id, ...after.map(s => s.id)]
          : [...before.map(s => s.id), req.params.id, ...after.map(s => s.id)];
      }

      for (let i = 0; i < orderedTargetIds.length; i++) {
        await storage.updateSkill(orderedTargetIds[i], { levelPosition: i + 1 });
      }

      // Recalculate Y coordinates globally (not just for the two touched levels):
      // y is a single cumulative sequence across the whole area/project, ordered by
      // level then levelPosition - never a per-level 100-600 range. Moving a node
      // across levels changes how many nodes sit ahead of every later level, so
      // every level from here on needs its y shifted, not just source/target.
      // Skipping this is what makes levels visually overlap on the canvas.
      const parentInfo = {
        areaId: parentType === "area" ? parentId : undefined,
        projectId: parentType === "project" ? parentId : undefined,
      };
      await storage.recalculateYCoordinates(parentInfo);

      // Recalculate final nodes and statuses for both levels. The moved skill's
      // status is explicit (excludeSkillId), so it's never overwritten here even
      // if the target level is still blocked (level > unlockedLevel).
      await storage.recalculateFinalNodes(currentLevel, parentInfo);
      await storage.recalculateFinalNodes(targetLevel, parentInfo);
      await storage.recalculateAvailableStatus(currentLevel, parentInfo);
      // A non-mastered moved node goes through the normal recalculation, so if it took the
      // slot of the unlocked level's "available" placeholder it becomes available itself.
      await storage.recalculateAvailableStatus(targetLevel, newStatus === "mastered" ? { ...parentInfo, excludeSkillId: req.params.id } : parentInfo);
      const openedLevel = await openNextLevelIfSourceCompleted(currentLevel, parentType, parentId);

      const finalAllSkills = parentType === "area"
        ? await storage.getSkills(parentId)
        : await storage.getProjectSkills(parentId);
      const finalMovedSkill = finalAllSkills.find(s => s.id === req.params.id);

      res.json({
        movedSkill: finalMovedSkill,
        sourceLevel: { skills: finalAllSkills.filter(s => s.level === currentLevel).sort((a, b) => a.levelPosition - b.levelPosition) },
        targetLevel: { skills: finalAllSkills.filter(s => s.level === targetLevel).sort((a, b) => a.levelPosition - b.levelPosition) },
        openedLevel,
      });
    } catch (error: any) {
      console.error("Error in change-level endpoint:", error);
      res.status(500).json({ message: error.message });
    }
  });

  // Reorder skill within same level (swap with adjacent)
  // Reordena los nodos pendientes de un nivel según una lista (orden de "Tareas de hoy", que tiene
  // que coincidir con el del árbol). Los nodos de la lista se reparten las mismas posiciones que ya
  // ocupaban, en el orden pedido; el resto del nivel no se mueve. Solo nodos sin confirmar (y nunca
  // el nodo base): así la cadena "confirmados primero" sigue valiendo, y el estado desbloqueado se
  // recalcula por posición (el primero sin confirmar queda desbloqueado).
  app.post("/api/skills/reorder-level", requireAuth, async (req, res) => {
    try {
      const { parentType, parentId, level, orderedIds } = req.body;
      if (!["area", "project"].includes(parentType) || typeof parentId !== "string" || typeof level !== "number" ||
          !Array.isArray(orderedIds) || orderedIds.some((id: unknown) => typeof id !== "string")) {
        return res.status(400).json({ message: "parentType, parentId, level y orderedIds son requeridos" });
      }
      const owner = parentType === "area" ? await storage.getArea(parentId) : await storage.getProject(parentId);
      if (!owner || owner.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para reordenar este nivel" });
      }
      const all = parentType === "area" ? await storage.getSkills(parentId) : await storage.getProjectSkills(parentId);
      const levelSkills = all.filter((s) => s.level === level && !s.parentSkillId);
      const moved = (orderedIds as string[]).map((id) => levelSkills.find((s) => s.id === id));
      if (moved.some((s) => !s || s.status === "mastered" || s.isAutoComplete === 1 || s.levelPosition === 1)) {
        return res.status(400).json({ message: "Solo se pueden reordenar nodos sin confirmar de ese nivel" });
      }
      const positions = moved.map((s) => s!.levelPosition ?? 0).sort((a, b) => a - b);
      for (let i = 0; i < moved.length; i++) {
        if (moved[i]!.levelPosition !== positions[i]) {
          await storage.updateSkill(moved[i]!.id, { levelPosition: positions[i] });
        }
      }
      const parentInfo = {
        areaId: parentType === "area" ? parentId : undefined,
        projectId: parentType === "project" ? parentId : undefined,
      };
      await storage.recalculateYCoordinates(parentInfo);
      await storage.recalculateFinalNodes(level, parentInfo);
      await storage.recalculateAvailableStatus(level, parentInfo);
      const refreshed = parentType === "area" ? await storage.getSkills(parentId) : await storage.getProjectSkills(parentId);
      res.json(refreshed.filter((s) => s.level === level).sort((a, b) => (a.levelPosition ?? 0) - (b.levelPosition ?? 0)));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/skills/:id/reorder", requireAuth, async (req, res) => {
    try {
      const { direction, parentType, parentId, currentLevel } = req.body;
      
      if (!direction || !["up", "down"].includes(direction)) {
        res.status(400).json({ message: "direction must be 'up' or 'down'" });
        return;
      }
      
      if (!parentType || !["area", "project"].includes(parentType)) {
        res.status(400).json({ message: "parentType must be 'area' or 'project'" });
        return;
      }
      
      if (!parentId) {
        res.status(400).json({ message: "parentId is required" });
        return;
      }

      const existingSkill = await storage.getSkill(req.params.id);
      if (!existingSkill) {
        res.status(404).json({ message: "Skill not found" });
        return;
      }

      // Verify ownership
      const isOwner = await verifySkillOwnership(existingSkill, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para reordenar este skill" });
        return;
      }

      // Get all skills in the parent
      let allSkills = [];
      if (parentType === "area") {
        allSkills = await storage.getSkills(parentId);
      } else {
        allSkills = await storage.getProjectSkills(parentId);
      }

      // Get skills in same level sorted by Y position
      const sameLevelSkills = allSkills
        .filter(s => s.level === currentLevel)
        .sort((a, b) => a.y - b.y);

      const currentIndex = sameLevelSkills.findIndex(s => s.id === req.params.id);
      if (currentIndex === -1) {
        res.status(404).json({ message: "Skill not found in this level" });
        return;
      }

      const neighborIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
      
      if (neighborIndex < 0 || neighborIndex >= sameLevelSkills.length) {
        res.status(400).json({ message: `Cannot move ${direction} - already at edge of level` });
        return;
      }

      const neighbor = sameLevelSkills[neighborIndex];

      // The skeleton node (levelPosition 1 / isAutoComplete) anchors the level and must stay
      // first: swapping with it (e.g. "up" on the first real node) pushes it into the middle
      // of the level and leaves no node at position 1.
      const isSkeleton = (s: typeof existingSkill) => s.isAutoComplete === 1 || s.levelPosition === 1;
      if (isSkeleton(existingSkill) || isSkeleton(neighbor)) {
        res.status(400).json({ message: "No se puede mover el nodo base del nivel" });
        return;
      }

      // Swap Y coordinates and levelPosition
      const tempY = existingSkill.y;
      const neighborY = neighbor.y;
      const tempLevelPosition = existingSkill.levelPosition;
      const neighborLevelPosition = neighbor.levelPosition;
      
      // Determine status swaps:
      // If one is available and other is locked, they swap statuses
      // Otherwise statuses stay the same
      let newSkillStatus = existingSkill.status;
      let newNeighborStatus = neighbor.status;
      
      if (existingSkill.status === "available" && neighbor.status === "locked") {
        newSkillStatus = "locked";
        newNeighborStatus = "available";
      } else if (existingSkill.status === "locked" && neighbor.status === "available") {
        newSkillStatus = "available";
        newNeighborStatus = "locked";
      }
      
      // Update both skills with swapped coordinates, positions, and statuses
      const updatedSkill = await storage.updateSkill(req.params.id, { 
        y: neighborY,
        levelPosition: neighborLevelPosition,
        status: newSkillStatus
      });
      const updatedNeighbor = await storage.updateSkill(neighbor.id, { 
        y: tempY,
        levelPosition: tempLevelPosition,
        status: newNeighborStatus
      });

      // Recalculate final node for this level only
      const parentInfo = {
        areaId: parentType === "area" ? parentId : undefined,
        projectId: parentType === "project" ? parentId : undefined
      };
      
      await storage.recalculateFinalNodes(currentLevel, parentInfo);
      
      // Recalculate available statuses to ensure consistency (Rule: exactly ONE available per level)
      await storage.recalculateAvailableStatus(currentLevel, parentInfo);

      // Fetch all updated skills of the level to return to client
      const updatedAllSkills = parentType === "area" 
        ? await storage.getSkills(parentId)
        : await storage.getProjectSkills(parentId);
      
      const levelSkillsUpdated = updatedAllSkills
        .filter(s => s.level === currentLevel)
        .sort((a, b) => a.levelPosition - b.levelPosition);

      res.json({ levelSkills: levelSkillsUpdated, updatedSkill, updatedNeighbor });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Generate 6 placeholder nodes for a new level (transactional, idempotent)
  app.post("/api/areas/:id/generate-level", requireAuth, async (req, res) => {
    try {
      const { level, force } = req.body;
      const areaId = req.params.id;

      console.log(`[generate-level] Starting for areaId="${areaId}", level=${level}, userId="${req.userId}"`);

      if (!level || typeof level !== "number") {
        console.error(`[generate-level] Invalid level: ${level}`);
        res.status(400).json({ message: "Level is required and must be a number" });
        return;
      }

      const existingArea = await storage.getArea(areaId);
      console.log(`[generate-level] Existing area:`, existingArea);

      if (!existingArea) {
        console.error(`[generate-level] Area not found: ${areaId}`);
        res.status(404).json({ message: "Area not found" });
        return;
      }
      if (existingArea.userId !== req.userId) {
        console.error(`[generate-level] User mismatch: area.userId="${existingArea.userId}" vs req.userId="${req.userId}"`);
        res.status(403).json({ message: "No tienes permiso para modificar esta área" });
        return;
      }

      // Validate: level must not exceed nextLevelToAssign + 2 (only +3 levels ahead).
      // `force` bypasses this - used by the Skill Designer's manual "add level" button,
      // whose entire purpose is to deliberately stage more than the usual 3 levels ahead.
      const maxAllowedLevel = existingArea.nextLevelToAssign + 2;
      if (!force && level > maxAllowedLevel) {
        console.error(`[generate-level] Level exceeds max allowed: ${level} > ${maxAllowedLevel}`);
        res.status(400).json({ message: `No puedes crear un nivel más allá de ${maxAllowedLevel}. Máximo +3 niveles adelante del completado.` });
        return;
      }
      
      // Check if level already has nodes - if so, just update area and return existing nodes
      let allSkills = await storage.getSkills(areaId);
      console.log(`[generate-level] All skills for area:`, allSkills.length);

      // Backfill any missing intermediate levels so level numbers stay contiguous.
      // Callers sometimes pre-stage a level several numbers ahead of the current max
      // (e.g. "3 locked levels ahead" logic); without this, the levels in between
      // never get created, leaving a permanent gap where nodes can't be edited.
      const maxExistingLevel = allSkills.length > 0 ? Math.max(...allSkills.map(s => s.level)) : 0;
      for (let missingLevel = maxExistingLevel + 1; missingLevel < level; missingLevel++) {
        console.warn(`[generate-level] Backfilling missing level ${missingLevel} before creating level ${level}`);
        await storage.generateLevelWithSkills(areaId, missingLevel, 0);
      }
      if (level > maxExistingLevel + 1) {
        allSkills = await storage.getSkills(areaId);
      }

      const existingLevelSkills = allSkills.filter(s => s.level === level);
      console.log(`[generate-level] Existing skills for level ${level}:`, existingLevelSkills.length);

      if (existingLevelSkills.length > 0) {
        console.log(`[generate-level] Level already has nodes, returning existing`);
        // Level already has nodes - update area's unlockedLevel, but only if this is
        // actually the next level to unlock. Calls that pre-stage a future locked level
        // (level far ahead of unlockedLevel) must not overwrite unlockedLevel.
        // Keep nextLevelToAssign at least 3 levels ahead to allow future level generation
        // Only a real level-up unlocks: the immediate next level, and only once the current
        // one is completed. The Designer's "add level" (and other staging calls) can land on
        // an existing next level while the current one is unfinished - that must not unlock it.
        const shouldUnlock = level === existingArea.unlockedLevel + 1
          && await isPreviousLevelCompleted(level, { areaId });
        const levelIsOpen = shouldUnlock || level <= existingArea.unlockedLevel;
        const updatedArea = await storage.updateArea(areaId, {
          ...(shouldUnlock ? { unlockedLevel: level } : {}),
          nextLevelToAssign: level + 3
        });
        
        // Ensure proper node states when opening an existing level
        const sortedSkills = [...existingLevelSkills].sort((a, b) => a.y - b.y);
        
        // Node 1 must be mastered with empty title
        const firstNode = sortedSkills[0];
        if (firstNode && (firstNode.status !== "mastered" || firstNode.title !== "")) {
          console.log(`[generate-level] Updating node 1 to mastered`);
          await storage.updateSkill(firstNode.id, { status: "mastered", title: "" });
        }
        
        // Since node 1 is mastered, node 2 should be available to unlock - but only in an
        // open level; a still-blocked future level keeps every node locked.
        const secondNode = sortedSkills[1];
        if (levelIsOpen && secondNode && secondNode.status === "locked") {
          console.log(`[generate-level] Unlocking node 2 to available`);
          await storage.updateSkill(secondNode.id, { status: "available" });
        }
        
        // Fetch all skills again to get the updated states
        const allUpdatedSkills = await storage.getSkills(areaId);
        const finalSkills = allUpdatedSkills.filter(s => s.level === level).sort((a, b) => a.y - b.y);
        
        console.log(`[generate-level] ✓ Returning level skills with updated states:`, finalSkills.length);
        res.status(200).json({ updatedArea, createdSkills: finalSkills });
        return;
      }
      
      // Get last skill to calculate starting Y position
      let startY = 100;
      if (allSkills.length > 0) {
        const lastSkill = allSkills.reduce((max, s) => s.y > max.y ? s : max, allSkills[0]);
        startY = lastSkill.y + 150;
      }
      
      console.log(`[generate-level] Creating new level with startY=${startY}`);
      // Use transactional method that updates area and creates all skills atomically
      const { updatedArea, createdSkills } = await storage.generateLevelWithSkills(areaId, level, startY);
      
      console.log(`[generate-level] ✓ Created level with ${createdSkills.length} skills`);
      res.status(201).json({ updatedArea, createdSkills });
    } catch (error: any) {
      console.error(`[generate-level] ERROR:`, error);
      res.status(500).json({ message: error.message });
    }
  });

  // Projects (protected)
  app.get("/api/projects", requireAuth, async (req, res) => {
    try {
      // Prevent HTTP caching to ensure fresh data
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');

      // Release any "Próximos" quests whose scheduled unlock moment has passed.
      await storage.activateDueUpcomingProjects(req.userId!);

      const projectsList = await storage.getProjects(req.userId!);
      const projectsWithSkills = await Promise.all(
        projectsList.map(async (project) => {
          const skills = await storage.getProjectSkills(project.id);
          return { ...project, skills };
        })
      );
      res.json(projectsWithSkills);
    } catch (error: any) {
      console.error('[GET /api/projects] Full error:', error);
      console.error('[GET /api/projects] Error stack:', error.stack);
      console.error('[GET /api/projects] Error name:', error.name);
      console.error('[GET /api/projects] Error code:', error.code);
      res.status(500).json({ message: error.message, code: error.code });
    }
  });

  app.post("/api/projects", requireAuth, async (req, res) => {
    try {
      const projectData = { ...req.body, userId: req.userId };
      const validatedProject = insertProjectSchema.parse(projectData);
      const project = await storage.createProject(validatedProject);
      
      // Automatically create levels 1-4 for new projects
      console.log(`[POST /api/projects] Creating levels 1-4 for new project: ${project.id}`);
      let startY = 100;
      let lastCreatedProject = project;
      
      for (let level = 1; level <= 4; level++) {
        try {
          const { updatedProject, createdSkills } = await storage.generateProjectLevelWithSkills(project.id, level, startY);
          lastCreatedProject = updatedProject;
          console.log(`[POST /api/projects] ✓ Created level ${level} with ${createdSkills.length} skills`);
          
          // Calculate next startY position
          if (createdSkills.length > 0) {
            const lastSkill = createdSkills.reduce((max, s) => s.y > max.y ? s : max, createdSkills[0]);
            startY = lastSkill.y + 150;
          }
        } catch (levelError) {
          console.error(`[POST /api/projects] Error creating level ${level}:`, levelError);
          // Continue to next level even if one fails
        }
      }
      
      // Update project: unlockedLevel=1 (visible), nextLevelToAssign=5 (next to create)
      const finalProject = await storage.updateProject(project.id, {
        unlockedLevel: 1,
        nextLevelToAssign: 5
      });
      
      // Get all skills for the response
      const allSkills = await storage.getProjectSkills(project.id);
      console.log(`[POST /api/projects] ✓ Project created with ${allSkills.length} total skills (4 levels × 6 nodes)`);
      res.status(201).json({ ...finalProject, skills: allSkills });
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/projects/:id", requireAuth, async (req, res) => {
    try {
      const existingProject = await storage.getProject(req.params.id);
      if (!existingProject) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este proyecto" });
        return;
      }
      const project = await storage.updateProject(req.params.id, req.body);
      res.json(project);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/projects/:id/xp", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const { delta } = req.body;

      if (typeof delta !== "number") {
        res.status(400).json({ error: "delta must be a number" });
        return;
      }

      const existingProject = await storage.getProject(id);
      if (!existingProject) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este proyecto" });
        return;
      }

      await storage.addProjectXp(id, delta);
      res.sendStatus(204);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/projects/:id", requireAuth, async (req, res) => {
    try {
      const existingProject = await storage.getProject(req.params.id);
      if (!existingProject) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar este proyecto" });
        return;
      }
      await storage.deleteProject(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/projects/archived", requireAuth, async (req, res) => {
    try {
      const archivedProjects = await storage.getArchivedProjects(req.userId!);
      const projectsWithSkills = await Promise.all(
        archivedProjects.map(async (project) => {
          const skills = await storage.getProjectSkills(project.id);
          return { ...project, skills };
        })
      );
      res.json(projectsWithSkills);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/projects/:id/archive", requireAuth, async (req, res) => {
    try {
      const existingProject = await storage.getProject(req.params.id);
      if (!existingProject) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para archivar este proyecto" });
        return;
      }
      const project = await storage.archiveProject(req.params.id);
      res.json(project);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/projects/:id/mark-completion-star", requireAuth, async (req, res) => {
    try {
      const existingProject = await storage.getProject(req.params.id);
      if (!existingProject) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este proyecto" });
        return;
      }
      await storage.markProjectSkillsCompletionStar(req.params.id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/projects/:id/unarchive", requireAuth, async (req, res) => {
    try {
      const existingProject = await storage.getProject(req.params.id);
      if (!existingProject) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para desarchivar este proyecto" });
        return;
      }
      
      const project = await storage.unarchiveProject(req.params.id);
      
      // Generate staged levels (N+1, N+2, N+3) after unarchiving
      if (project && project.unlockedLevel) {
        const baseLevel = project.unlockedLevel;
        const stagedLevels = [baseLevel + 1, baseLevel + 2, baseLevel + 3];
        
        for (const level of stagedLevels) {
          try {
            // Check if level already exists
            const existingSkills = await storage.getProjectSkills(req.params.id);
            const hasLevel = existingSkills.some(s => s.level === level);
            
            if (!hasLevel) {
              // Generate the level
              let startY = 100;
              if (existingSkills.length > 0) {
                const lastSkill = existingSkills.reduce((max, s) => s.y > max.y ? s : max, existingSkills[0]);
                startY = lastSkill.y + 150;
              }
              
              await storage.generateProjectLevelWithSkills(req.params.id, level, startY);
              console.log(`[unarchive-project] Generated staged level ${level}`);
            }
          } catch (error) {
            console.error(`[unarchive-project] Error generating level ${level}:`, error);
            // Continue with next level even if one fails
          }
        }
      }
      
      res.json(project);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/projects/:id/generate-level", requireAuth, async (req, res) => {
    try {
      const { level, force } = req.body;
      const projectId = req.params.id;

      console.log(`[generate-level-project] Starting for projectId="${projectId}", level=${level}, userId="${req.userId}"`);

      if (!level || typeof level !== "number") {
        console.error(`[generate-level-project] Invalid level: ${level}`);
        res.status(400).json({ message: "Level is required and must be a number" });
        return;
      }

      const existingProject = await storage.getProject(projectId);
      console.log(`[generate-level-project] Existing project:`, existingProject ? { id: existingProject.id, name: existingProject.name } : "NOT FOUND");

      if (!existingProject) {
        console.error(`[generate-level-project] Project not found: ${projectId}`);
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        console.error(`[generate-level-project] User mismatch: project.userId="${existingProject.userId}" vs req.userId="${req.userId}"`);
        res.status(403).json({ message: "No tienes permiso para modificar este proyecto" });
        return;
      }

      // Validate: level must not exceed nextLevelToAssign + 2 (only +3 levels ahead).
      // `force` bypasses this - used by the Skill Designer's manual "add level" button,
      // whose entire purpose is to deliberately stage more than the usual 3 levels ahead.
      const maxAllowedLevel = existingProject.nextLevelToAssign + 2;
      if (!force && level > maxAllowedLevel) {
        console.error(`[generate-level-project] Level exceeds max allowed: ${level} > ${maxAllowedLevel}`);
        res.status(400).json({ message: `No puedes crear un nivel más allá de ${maxAllowedLevel}. Máximo +3 niveles adelante del completado.` });
        return;
      }
      
      let allSkills = await storage.getProjectSkills(projectId);
      console.log(`[generate-level-project] All skills for project:`, allSkills.length);

      // Backfill any missing intermediate levels so level numbers stay contiguous.
      // See the equivalent comment in the area generate-level handler above.
      const maxExistingLevel = allSkills.length > 0 ? Math.max(...allSkills.map(s => s.level)) : 0;
      for (let missingLevel = maxExistingLevel + 1; missingLevel < level; missingLevel++) {
        console.warn(`[generate-level-project] Backfilling missing level ${missingLevel} before creating level ${level}`);
        await storage.generateProjectLevelWithSkills(projectId, missingLevel, 0);
      }
      if (level > maxExistingLevel + 1) {
        allSkills = await storage.getProjectSkills(projectId);
      }

      const existingLevelSkills = allSkills.filter(s => s.level === level);
      console.log(`[generate-level-project] Existing skills for level ${level}:`, existingLevelSkills.length);

      if (existingLevelSkills.length > 0) {
        console.log(`[generate-level-project] Level already has nodes, returning existing`);
        // Only unlock if this is actually the next level; pre-staging a future locked
        // level must not overwrite unlockedLevel.
        // Only a real level-up unlocks - see the matching comment in the area version above.
        const shouldUnlock = level === existingProject.unlockedLevel + 1
          && await isPreviousLevelCompleted(level, { projectId });
        const levelIsOpen = shouldUnlock || level <= existingProject.unlockedLevel;
        const updatedProject = await storage.updateProject(projectId, {
          ...(shouldUnlock ? { unlockedLevel: level } : {}),
          // Keep nextLevelToAssign at least 3 levels ahead (matches the area version of this
          // endpoint) - setting it to just `level` made it drift low every time an
          // already-generated level was reopened, which then made the "+3 ahead" cap below
          // wrongly reject legitimate future generate-level calls (e.g. the Designer's
          // manual "add level" button).
          nextLevelToAssign: level + 3
        });
        
        // Ensure proper node states when opening an existing level
        const sortedSkills = [...existingLevelSkills].sort((a, b) => a.y - b.y);
        
        // Node 1 must be mastered with empty title
        const firstNode = sortedSkills[0];
        if (firstNode && (firstNode.status !== "mastered" || firstNode.title !== "")) {
          console.log(`[generate-level-project] Updating node 1 to mastered`);
          await storage.updateSkill(firstNode.id, { status: "mastered", title: "" });
        }
        
        // Since node 1 is mastered, node 2 should be available to unlock - but only in an
        // open level; a still-blocked future level keeps every node locked.
        const secondNode = sortedSkills[1];
        if (levelIsOpen && secondNode && secondNode.status === "locked") {
          console.log(`[generate-level-project] Unlocking node 2 to available`);
          await storage.updateSkill(secondNode.id, { status: "available" });
        }
        
        // Fetch all skills again to get the updated states
        const allUpdatedSkills = await storage.getProjectSkills(projectId);
        const finalSkills = allUpdatedSkills.filter(s => s.level === level).sort((a, b) => a.y - b.y);
        
        console.log(`[generate-level-project] ✓ Returning level skills with updated states:`, finalSkills.length);
        res.status(200).json({ updatedProject, createdSkills: finalSkills });
        return;
      }
      
      let startY = 100;
      if (allSkills.length > 0) {
        const lastSkill = allSkills.reduce((max, s) => s.y > max.y ? s : max, allSkills[0]);
        startY = lastSkill.y + 150;
      }
      
      console.log(`[generate-level-project] Creating new level with startY=${startY}`);
      const { updatedProject, createdSkills } = await storage.generateProjectLevelWithSkills(projectId, level, startY);
      
      console.log(`[generate-level-project] ✓ Created level with ${createdSkills.length} skills`);
      res.status(201).json({ updatedProject, createdSkills });
    } catch (error: any) {
      console.error(`[generate-level-project] ERROR:`, error);
      res.status(500).json({ message: error.message });
    }
  });

  // Skills for projects (protected)
  app.post("/api/projects/:id/skills", requireAuth, async (req, res) => {
    try {
      const projectId = req.params.id;
      
      // Verify project ownership
      const existingProject = await storage.getProject(projectId);
      if (!existingProject) {
        res.status(404).json({ message: "Project not found" });
        return;
      }
      if (existingProject.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para agregar skills a este proyecto" });
        return;
      }
      
      const validatedSkill = insertSkillSchema.parse({ ...req.body, projectId });
      const skillLevel = validatedSkill.level ?? 1;
      
      const currentCount = await storage.countProjectSkillsInLevel(projectId, skillLevel);
      
      if (currentCount >= 6) {
        res.status(400).json({ message: "Este nivel ya tiene 6 nodos. Completa el nodo final para desbloquear el siguiente nivel." });
        return;
      }
      
      const levelPosition = currentCount + 1;
      
      // First node of level is always mastered with empty title
      let enforcedStatus: string;
      let enforcedTitle: string;
      
      if (levelPosition === 1) {
        enforcedStatus = "mastered";
        enforcedTitle = "";
      } else {
        enforcedStatus = "locked";
        enforcedTitle = validatedSkill.title;
      }
      
      const enforcedManualLock = levelPosition > 1 ? 0 : (validatedSkill.manualLock || 0);
      
      const skillWithPosition = {
        ...validatedSkill,
        projectId,
        level: skillLevel,
        levelPosition,
        isFinalNode: 0 as 0 | 1,
        status: enforcedStatus,
        title: enforcedTitle,
        manualLock: enforcedManualLock as 0 | 1,
      };
      
      const skill = await storage.createSkill(skillWithPosition);
      
      // Recalculate Y coordinates for all nodes in the project
      await storage.recalculateYCoordinates({
        projectId: validatedSkill.projectId || undefined,
      });
      
      res.status(201).json(skill);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  // Sub-nodos con fecha planeada o completados (para "Hoy" y el calendario de actividades).
  app.get("/api/sub-skills/dated", requireAuth, async (req, res) => {
    try {
      res.json(await storage.getDatedSubSkills(req.userId!));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Sub-skills (protected)
  app.get("/api/skills/:id/subskills", requireAuth, async (req, res) => {
    try {
      const parentSkillId = req.params.id;
      const subSkills = await storage.getSubSkills(parentSkillId);
      // withChildren=1: también los sub-nodos de cada sub-nodo (un nivel más), para que "Tareas de
      // hoy" los muestre anidados adentro de su sub-nodo. Se distinguen por parentSkillId.
      if (req.query.withChildren === "1") {
        const children = (await Promise.all(subSkills.map((s) => storage.getSubSkills(s.id)))).flat();
        res.json([...subSkills, ...children]);
        return;
      }
      res.json(subSkills);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/skills/:id/subskills/generate-level", requireAuth, async (req, res) => {
    try {
      const { level } = req.body;
      const parentSkillId = req.params.id;
      
      if (!level || typeof level !== "number") {
        res.status(400).json({ message: "Level is required and must be a number" });
        return;
      }
      
      // Verify ownership of parent skill using recursive check
      const isOwner = await verifySkillOwnership(parentSkillId, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para agregar sub-skills a este recurso" });
        return;
      }
      
      const allSubSkills = await storage.getSubSkills(parentSkillId);
      const existingLevelSkills = allSubSkills.filter(s => s.level === level);
      
      if (existingLevelSkills.length > 0) {
        // For all levels, ensure first node is mastered with empty title
        let finalSkills = existingLevelSkills;
        const sortedSkills = [...existingLevelSkills].sort((a, b) => a.y - b.y);
        const firstNode = sortedSkills[0];
        if (firstNode && (firstNode.status !== "mastered" || firstNode.title !== "")) {
          await storage.updateSkill(firstNode.id, { status: "mastered", title: "" });
          // Fetch the updated skill to ensure we have the latest version
          const updatedFirstNode = await storage.getSkill(firstNode.id);
          if (updatedFirstNode) {
            finalSkills = existingLevelSkills.map(s => 
              s.id === firstNode.id ? updatedFirstNode : s
            );
          }
        }
        
        const parentSkill = await storage.getSkill(parentSkillId);
        res.status(200).json({ parentSkill, createdSkills: finalSkills });
        return;
      }
      
      let startY = 100;
      if (allSubSkills.length > 0) {
        const lastSkill = allSubSkills.reduce((max, s) => s.y > max.y ? s : max, allSubSkills[0]);
        startY = lastSkill.y + 150;
      }
      
      const { parentSkill, createdSkills } = await storage.generateSubSkillLevel(parentSkillId, level, startY);
      
      res.status(201).json({ parentSkill, createdSkills });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/skills/:id/subskills", requireAuth, async (req, res) => {
    try {
      const parentSkillId = req.params.id;
      
      const isOwner = await verifySkillOwnership(parentSkillId, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para borrar estas sub-skills" });
        return;
      }
      
      await storage.deleteSubSkills(parentSkillId);
      res.status(200).json({ message: "Sub-skills deleted successfully" });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/skills/:id/subskills", requireAuth, async (req, res) => {
    try {
      const parentSkillId = req.params.id;
      
      // Verify ownership of parent skill using recursive check
      const isOwner = await verifySkillOwnership(parentSkillId, req.userId!);
      if (!isOwner) {
        res.status(403).json({ message: "No tienes permiso para agregar sub-skills a este recurso" });
        return;
      }
      
      const validatedSkill = insertSkillSchema.parse({ ...req.body, parentSkillId });
      const skillLevel = validatedSkill.level ?? 1;
      
      const currentCount = await storage.countSubSkillsInLevel(parentSkillId, skillLevel);
      
      if (currentCount >= 6) {
        res.status(400).json({ message: "Este nivel ya tiene 6 nodos. Completa el nodo final para desbloquear el siguiente nivel." });
        return;
      }
      
      const levelPosition = currentCount + 1;
      
      // First node of level is always mastered with empty title
      let enforcedStatus: string;
      let enforcedTitle: string;
      
      if (levelPosition === 1) {
        enforcedStatus = "mastered";
        enforcedTitle = "";
      } else {
        enforcedStatus = "locked";
        enforcedTitle = validatedSkill.title;
      }
      
      const enforcedManualLock = levelPosition > 1 ? 0 : (validatedSkill.manualLock || 0);
      
      const skillWithPosition = {
        ...validatedSkill,
        parentSkillId,
        level: skillLevel,
        levelPosition,
        isFinalNode: 0 as 0 | 1,
        status: enforcedStatus,
        title: enforcedTitle,
        manualLock: enforcedManualLock as 0 | 1,
      };
      
      const skill = await storage.createSkill(skillWithPosition);
      
      // Recalculate Y coordinates for all sub-skills under the parent
      await storage.recalculateYCoordinates({
        parentSkillId: validatedSkill.parentSkillId || undefined,
      });
      
      res.status(201).json(skill);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  // Journal - Characters
  app.get("/api/journal/characters", requireAuth, async (req, res) => {
    try {
      const characters = await storage.getJournalCharacters(req.userId!);
      res.json(characters);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/characters", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertJournalCharacterSchema.parse(data);
      const character = await storage.createJournalCharacter(validated);
      res.status(201).json(character);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/journal/characters/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalCharacter(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Character not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este personaje" });
        return;
      }
      const updated = await storage.updateJournalCharacter(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/journal/characters/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalCharacter(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Character not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar este personaje" });
        return;
      }
      await storage.deleteJournalCharacter(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Places
  app.get("/api/journal/places", requireAuth, async (req, res) => {
    try {
      const places = await storage.getJournalPlaces(req.userId!);
      res.json(places);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/places", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertJournalPlaceSchema.parse(data);
      const place = await storage.createJournalPlace(validated);
      res.status(201).json(place);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/journal/places/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalPlace(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Place not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este lugar" });
        return;
      }
      const updated = await storage.updateJournalPlace(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/journal/places/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalPlace(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Place not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar este lugar" });
        return;
      }
      await storage.deleteJournalPlace(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Shadows
  app.get("/api/journal/shadows", requireAuth, async (req, res) => {
    try {
      const shadows = await storage.getJournalShadows(req.userId!);
      res.json(shadows);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Upload image for bestiary (must be before generic POST shadows route)
  app.post("/api/journal/shadows/upload", requireAuth, async (req, res) => {
    try {
      const bb = Busboy({ headers: req.headers });
      let uploadedFile: { filename: string; mimetype: string; size: number } | null = null;
      let fileBuffer: Buffer | null = null;

      bb.on("file", async (fieldname: string, file: any, info: any) => {
        const { filename, encoding, mimeType } = info;
        
        // Validate image type
        const allowedMimes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
        if (!allowedMimes.includes(mimeType)) {
          res.status(400).json({ message: "Solo se permiten imágenes (JPEG, PNG, GIF, WebP)" });
          return;
        }

        // Read file into buffer
        const chunks: Buffer[] = [];
        file.on("data", (chunk: any) => chunks.push(chunk));
        file.on("end", async () => {
          fileBuffer = Buffer.concat(chunks);
          
          // Limit file size to 2MB (will be ~2.6MB as Base64)
          if (fileBuffer.length > 2 * 1024 * 1024) {
            res.status(400).json({ message: "La imagen no puede ser mayor a 2MB" });
            return;
          }
          
          uploadedFile = { filename, mimetype: mimeType, size: fileBuffer.length };
        });
      });

      bb.on("close", async () => {
        if (!fileBuffer || !uploadedFile) {
          res.status(400).json({ message: "No se recibió ningún archivo" });
          return;
        }

        try {
          // Convert buffer to Base64 data URL (stored in Neon, never lost)
          const base64 = fileBuffer.toString("base64");
          const imageUrl = `data:${uploadedFile.mimetype};base64,${base64}`;
          
          // Log size for debugging
          console.log(`[upload] Image size: ${fileBuffer.length}B, Base64 size: ${imageUrl.length}B`);
          
          res.json({ imageUrl });
        } catch (error: any) {
          res.status(500).json({ message: "Error al procesar la imagen: " + error.message });
        }
      });

      bb.on("error", (error: any) => {
        res.status(400).json({ message: "Error al procesar el archivo: " + error.message });
      });

      req.pipe(bb);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/shadows", requireAuth, async (req, res) => {
    try {
      console.log("[POST /api/journal/shadows] Creating shadow for user:", req.userId);
      console.log("[POST /api/journal/shadows] Data:", {
        name: req.body.name,
        description: req.body.description?.substring(0, 50) + "...",
        hasImage: !!req.body.imageUrl,
        imageSize: req.body.imageUrl?.length || 0,
      });
      
      const data = { ...req.body, userId: req.userId };
      const validated = insertJournalShadowSchema.parse(data);
      const shadow = await storage.createJournalShadow(validated);
      
      console.log("[POST /api/journal/shadows] Created shadow:", shadow.id);
      res.status(201).json(shadow);
    } catch (error: any) {
      console.error("[POST /api/journal/shadows] Error:", error);
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/journal/shadows/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalShadow(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Shadow not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta sombra" });
        return;
      }
      const updated = await storage.updateJournalShadow(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/journal/shadows/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalShadow(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Shadow not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta sombra" });
        return;
      }
      await storage.deleteJournalShadow(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Bestiary beast pages (extra pages beyond the beast's base name/description/image)
  app.get("/api/journal/shadows/:id/pages", requireAuth, async (req, res) => {
    try {
      const shadow = await storage.getJournalShadow(req.params.id);
      if (!shadow || shadow.userId !== req.userId) {
        res.status(404).json({ message: "Shadow not found" });
        return;
      }
      const pages = await storage.getJournalShadowPages(req.params.id);
      res.json(pages);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/shadows/:id/pages", requireAuth, async (req, res) => {
    try {
      const shadow = await storage.getJournalShadow(req.params.id);
      if (!shadow || shadow.userId !== req.userId) {
        res.status(404).json({ message: "Shadow not found" });
        return;
      }
      const validated = insertJournalShadowPageSchema.parse({
        description: req.body.description ?? "",
        imageUrl: req.body.imageUrl ?? null,
        shadowId: req.params.id,
        pageOrder: 0,
      });
      const page = await storage.createJournalShadowPage(validated);
      res.status(201).json(page);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/journal/shadow-pages/:id", requireAuth, async (req, res) => {
    try {
      const page = await storage.getJournalShadowPage(req.params.id);
      if (!page) {
        res.status(404).json({ message: "Page not found" });
        return;
      }
      const shadow = await storage.getJournalShadow(page.shadowId);
      if (!shadow || shadow.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta página" });
        return;
      }
      const updated = await storage.updateJournalShadowPage(req.params.id, {
        description: req.body.description,
        imageUrl: req.body.imageUrl,
      });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/journal/shadow-pages/:id", requireAuth, async (req, res) => {
    try {
      const page = await storage.getJournalShadowPage(req.params.id);
      if (!page) {
        res.status(404).json({ message: "Page not found" });
        return;
      }
      const shadow = await storage.getJournalShadow(page.shadowId);
      if (!shadow || shadow.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta página" });
        return;
      }
      await storage.deleteJournalShadowPage(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Strategies (misma forma que Learnings; ver journal_strategies en schema.ts)
  app.get("/api/journal/strategies", requireAuth, async (req, res) => {
    try {
      const skillId = req.query.skillId as string | undefined;
      const areaId = req.query.areaId as string | undefined;
      const projectId = req.query.projectId as string | undefined;
      const strategies = await storage.getJournalStrategies(req.userId!);
      let filtered = strategies;
      if (skillId) {
        filtered = strategies.filter(s => s.skillId === skillId);
      } else if (areaId || projectId) {
        const scopeSkillIds = new Set(await storage.getAllSkillIdsInScope({ areaId, projectId }));
        // Una estrategia asignada a mano a un área/quest cuenta solo para esa.
        filtered = strategies.filter(s => s.areaId || s.projectId
          ? (areaId ? s.areaId === areaId : s.projectId === projectId)
          : s.skillId != null && scopeSkillIds.has(s.skillId));
      }
      res.json(filtered);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/strategies", requireAuth, async (req, res) => {
    try {
      const validated = insertJournalStrategySchema.parse({ ...req.body, userId: req.userId });
      // Guardada como "Útil": arranca con +1.
      const strategy = await storage.createJournalStrategy({
        ...validated,
        useCount: Math.max(validated.useCount ?? 0, usefulBonus(null, validated.label ?? "para-intentar")),
      });
      res.status(201).json(strategy);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  // Usar una estrategia (elegida o nueva) desde el modal de feedback: la crea si no existe,
  // le suma un uso con `count` y le pone la etiqueta elegida.
  app.post("/api/journal/strategies/use", requireAuth, async (req, res) => {
    try {
      const { title, label, skillId, count } = req.body ?? {};
      if (typeof title !== "string" || !title.trim()) {
        res.status(400).json({ message: "Falta la estrategia" });
        return;
      }
      if (label !== undefined && !STRATEGY_LABELS.includes(label)) {
        res.status(400).json({ message: "Etiqueta inválida" });
        return;
      }
      const result = await upsertJournalStrategy(req.userId!, title, typeof skillId === "string" ? skillId : null, { count: count === true, label });
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/journal/strategies/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteJournalStrategy(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/journal/strategies/:id", requireAuth, async (req, res) => {
    try {
      const { title, sentence, label } = req.body;
      const data: any = {};
      if (title !== undefined) data.title = title;
      if (sentence !== undefined) data.sentence = sentence;
      if (req.body.areaId !== undefined) data.areaId = req.body.areaId;
      if (req.body.projectId !== undefined) data.projectId = req.body.projectId;
      if (label !== undefined) {
        if (!STRATEGY_LABELS.includes(label)) {
          res.status(400).json({ message: "Etiqueta inválida" });
          return;
        }
        data.label = label;
        // Editada a "Útil" (desde otra etiqueta): +1.
        const current = (await storage.getJournalStrategies(req.userId!)).find((s) => s.id === req.params.id);
        if (current && usefulBonus(current.label, label)) data.useCount = (current.useCount ?? 0) + 1;
      }
      const strategy = await storage.updateJournalStrategy(req.params.id, data);
      if (!strategy) {
        res.status(404).json({ message: "Estrategia no encontrada" });
        return;
      }
      res.json(strategy);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Discoveries (misma forma que Learnings; ver journal_discoveries en schema.ts)
  app.get("/api/journal/discoveries", requireAuth, async (req, res) => {
    try {
      const skillId = req.query.skillId as string | undefined;
      const areaId = req.query.areaId as string | undefined;
      const projectId = req.query.projectId as string | undefined;
      const discoveries = await storage.getJournalDiscoveries(req.userId!);
      let filtered = discoveries;
      if (skillId) {
        filtered = discoveries.filter(d => d.skillId === skillId);
      } else if (areaId || projectId) {
        const scopeSkillIds = new Set(await storage.getAllSkillIdsInScope({ areaId, projectId }));
        // Un descubrimiento asignado a mano a un área/quest cuenta solo para esa.
        filtered = discoveries.filter(d => d.areaId || d.projectId
          ? (areaId ? d.areaId === areaId : d.projectId === projectId)
          : d.skillId != null && scopeSkillIds.has(d.skillId));
      }
      // El Journal agrupa por área/quest: se resuelve acá porque el nodo puede ser un sub-nodo
      // que el front no tiene cargado (igual que en /api/journal/questions).
      const scopes = await storage.getSkillRootScopes(
        Array.from(new Set(filtered.map(d => d.skillId).filter((id): id is string => !!id)))
      );
      res.json(filtered.map(d => {
        if (d.areaId || d.projectId) return d;
        const scope = d.skillId ? scopes.get(d.skillId) : undefined;
        return { ...d, areaId: scope?.areaId || null, projectId: scope?.projectId || null };
      }));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/discoveries", requireAuth, async (req, res) => {
    try {
      const validated = insertJournalDiscoverySchema.parse({ ...req.body, userId: req.userId });
      const discovery = await storage.createJournalDiscovery(validated);
      res.status(201).json(discovery);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.delete("/api/journal/discoveries/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteJournalDiscovery(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/journal/discoveries/:id", requireAuth, async (req, res) => {
    try {
      const { title, sentence } = req.body;
      const data: any = {};
      if (title !== undefined) data.title = title;
      if (sentence !== undefined) data.sentence = sentence;
      if (req.body.areaId !== undefined) data.areaId = req.body.areaId;
      if (req.body.projectId !== undefined) data.projectId = req.body.projectId;
      const discovery = await storage.updateJournalDiscovery(req.params.id, data);
      if (!discovery) {
        res.status(404).json({ message: "Descubrimiento no encontrado" });
        return;
      }
      res.json(discovery);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Me cuesta (ver journal_struggles en schema.ts). Cada cambio de nivel/estado se
  // agrega a `history` acá en el server.
  app.get("/api/journal/struggles", requireAuth, async (req, res) => {
    try {
      res.json(await storage.getJournalStruggles(req.userId!));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/struggles", requireAuth, async (req, res) => {
    try {
      const validated = insertJournalStruggleSchema.parse({ ...req.body, userId: req.userId });
      const at = new Date().toISOString();
      const level = validated.level ?? 3;
      const status = struggleStatusForLevel(level);
      const history: StruggleHistoryEntry[] = [
        { at, field: "level", from: null, to: level },
        { at, field: "status", from: null, to: status },
      ];
      const struggle = await storage.createJournalStruggle({ ...validated, level, status, history });
      res.status(201).json(struggle);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.delete("/api/journal/struggles/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalStruggle(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        res.status(404).json({ message: "Entrada no encontrada" });
        return;
      }
      await storage.deleteJournalStruggle(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/journal/struggles/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getJournalStruggle(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        res.status(404).json({ message: "Entrada no encontrada" });
        return;
      }
      // El estado no se manda: sale del nivel (ver struggleStatusForLevel).
      const { title, sentence, level } = req.body;
      const data: any = {};
      if (typeof title === "string") data.title = title;
      if (typeof sentence === "string") data.sentence = sentence;
      const at = new Date().toISOString();
      const history: StruggleHistoryEntry[] = [...(existing.history ?? [])];
      if (level !== undefined) {
        if (!Number.isInteger(level) || level < 0 || level > 5) {
          res.status(400).json({ message: "El nivel tiene que ser un entero del 0 al 5" });
          return;
        }
        if (level !== existing.level) {
          data.level = level;
          history.push({ at, field: "level", from: existing.level, to: level });
        }
        const status = struggleStatusForLevel(level);
        if (status !== existing.status) {
          data.status = status;
          history.push({ at, field: "status", from: existing.status, to: status });
        }
      }
      if (history.length !== (existing.history ?? []).length) data.history = history;
      if (Object.keys(data).length === 0) {
        res.json(existing);
        return;
      }
      res.json(await storage.updateJournalStruggle(req.params.id, data));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Questions (misma forma que Strategies; ver journal_questions en schema.ts)
  app.get("/api/journal/questions", requireAuth, async (req, res) => {
    try {
      const skillId = req.query.skillId as string | undefined;
      const areaId = req.query.areaId as string | undefined;
      const projectId = req.query.projectId as string | undefined;
      const questions = await storage.getJournalQuestions(req.userId!);
      let filtered = questions;
      if (skillId) {
        filtered = questions.filter(q => q.skillId === skillId);
      } else if (areaId || projectId) {
        const scopeSkillIds = new Set(await storage.getAllSkillIdsInScope({ areaId, projectId }));
        // Una pregunta asignada a mano a un área/quest cuenta solo para esa.
        filtered = questions.filter(q => q.areaId || q.projectId
          ? (areaId ? q.areaId === areaId : q.projectId === projectId)
          : q.skillId != null && scopeSkillIds.has(q.skillId));
      }
      // El Journal agrupa por área/quest: se resuelve acá porque el nodo puede ser un sub-nodo
      // que el front no tiene cargado. Sin nodo de origen, vale el del nodo Reflexión.
      const scopeSkillIdOf = (q: typeof filtered[number]) => q.skillId || q.reflectionSkillId;
      const scopes = await storage.getSkillRootScopes(
        Array.from(new Set(filtered.map(scopeSkillIdOf).filter((id): id is string => !!id)))
      );
      // Pregunta pasada a nodo Reflexión: el Journal la oculta hasta que el nodo se completa, y
      // después la muestra con sus registros. Si el nodo se borró, vuelve a ser una pregunta normal.
      const reflectionNodes = new Map<string, { status: string; entries: { date: string; time?: string; text: string }[] }>();
      for (const id of Array.from(new Set(filtered.map(q => q.reflectionSkillId).filter((id): id is string => !!id)))) {
        const node = await storage.getSkill(id);
        if (node) reflectionNodes.set(id, { status: node.status, entries: node.reflectionEntries ?? [] });
      }
      res.json(filtered.map(q => {
        const scopeSkillId = scopeSkillIdOf(q);
        const assigned = !!(q.areaId || q.projectId);
        return {
          ...q,
          areaId: assigned ? q.areaId : (scopeSkillId && scopes.get(scopeSkillId)?.areaId) || null,
          projectId: assigned ? q.projectId : (scopeSkillId && scopes.get(scopeSkillId)?.projectId) || null,
          reflectionNode: (q.reflectionSkillId && reflectionNodes.get(q.reflectionSkillId)) || null,
        };
      }));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/questions", requireAuth, async (req, res) => {
    try {
      const validated = insertJournalQuestionSchema.parse({ ...req.body, userId: req.userId });
      const question = await storage.createJournalQuestion(validated);
      res.status(201).json(question);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.delete("/api/journal/questions/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteJournalQuestion(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/journal/questions/:id", requireAuth, async (req, res) => {
    try {
      const { title, sentence } = req.body;
      const data: any = {};
      if (title !== undefined) data.title = title;
      if (sentence !== undefined) data.sentence = sentence;
      if (req.body.reflectionSkillId !== undefined) data.reflectionSkillId = req.body.reflectionSkillId;
      if (req.body.areaId !== undefined) data.areaId = req.body.areaId;
      if (req.body.projectId !== undefined) data.projectId = req.body.projectId;
      const question = await storage.updateJournalQuestion(req.params.id, data);
      if (!question) {
        res.status(404).json({ message: "Pregunta no encontrada" });
        return;
      }
      res.json(question);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Learnings
  app.get("/api/journal/learnings", requireAuth, async (req, res) => {
    try {
      const skillId = req.query.skillId as string | undefined;
      const areaId = req.query.areaId as string | undefined;
      const projectId = req.query.projectId as string | undefined;
      console.log("[GET /api/journal/learnings]", { userId: req.userId, skillId, areaId, projectId });

      const learnings = await storage.getJournalLearnings(req.userId!);
      console.log("[GET /api/journal/learnings] Total learnings:", learnings.length);

      let filtered = learnings;
      if (skillId) {
        filtered = learnings.filter(l => l.skillId === skillId);
      } else if (areaId || projectId) {
        // Every skill id in this area/quest, including sub-skill trees at any depth -- a
        // learning logged against a node inside a sub-skill tree still counts toward its
        // owning area/quest's own tally (see getAllSkillIdsInScope).
        const scopeSkillIds = new Set(await storage.getAllSkillIdsInScope({ areaId, projectId }));
        filtered = learnings.filter(l => l.skillId != null && scopeSkillIds.has(l.skillId));
      }
      console.log("[GET /api/journal/learnings] Filtered learnings:", filtered.length, "for skillId:", skillId, "areaId:", areaId, "projectId:", projectId);

      res.json(filtered);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/learnings", requireAuth, async (req, res) => {
    try {
      console.log("[POST /api/journal/learnings]", {
        userId: req.userId,
        body: req.body,
      });
      
      const data = { ...req.body, userId: req.userId };
      console.log("[POST /api/journal/learnings] Data to validate:", data);
      
      const validated = insertJournalLearningSchema.parse(data);
      console.log("[POST /api/journal/learnings] Validated:", validated);
      
      const learning = await storage.createJournalLearning(validated);
      console.log("[POST /api/journal/learnings] Created:", learning);
      
      res.status(201).json(learning);
    } catch (error: any) {
      console.error("[POST /api/journal/learnings] Error:", error.message);
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.delete("/api/journal/learnings/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteJournalLearning(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/journal/learnings/:id", requireAuth, async (req, res) => {
    try {
      console.log('[routes] PATCH /api/journal/learnings/:id called');
      console.log('[routes] req.params.id:', req.params.id);
      console.log('[routes] req.body:', req.body);
      
      const { title, sentence } = req.body;
      const data: any = {};
      if (title !== undefined) data.title = title;
      if (sentence !== undefined) data.sentence = sentence;
      
      console.log('[routes] Updating with data:', data);
      const learning = await storage.updateJournalLearning(req.params.id, data);
      console.log('[routes] Update result:', learning);
      
      if (!learning) {
        res.status(404).json({ message: "Pensamiento no encontrado" });
        return;
      }
      res.json(learning);
    } catch (error: any) {
      console.error('[routes] PATCH error:', error);
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Tools
  app.get("/api/journal/tools", requireAuth, async (req, res) => {
    try {
      const skillId = req.query.skillId as string | undefined;
      const areaId = req.query.areaId as string | undefined;
      const projectId = req.query.projectId as string | undefined;
      console.log("[GET /api/journal/tools]", { userId: req.userId, skillId, areaId, projectId });

      const tools = await storage.getJournalTools(req.userId!);
      console.log("[GET /api/journal/tools] Total tools:", tools.length);

      let filtered = tools;
      if (skillId) {
        filtered = tools.filter(t => t.skillId === skillId);
      } else if (areaId || projectId) {
        const scopeSkillIds = new Set(await storage.getAllSkillIdsInScope({ areaId, projectId }));
        filtered = tools.filter(t => t.skillId != null && scopeSkillIds.has(t.skillId));
      }
      console.log("[GET /api/journal/tools] Filtered tools:", filtered.length, "for skillId:", skillId, "areaId:", areaId, "projectId:", projectId);

      res.json(filtered);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/tools", requireAuth, async (req, res) => {
    try {
      console.log("[POST /api/journal/tools]", {
        userId: req.userId,
        body: req.body,
      });
      
      const data = { ...req.body, userId: req.userId };
      console.log("[POST /api/journal/tools] Data to validate:", data);
      
      const validated = insertJournalToolSchema.parse(data);
      console.log("[POST /api/journal/tools] Validated:", validated);
      
      const tool = await storage.createJournalTool(validated);
      console.log("[POST /api/journal/tools] Created:", tool);
      
      res.status(201).json(tool);
    } catch (error: any) {
      console.error("[POST /api/journal/tools] Error:", error.message);
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.delete("/api/journal/tools/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteJournalTool(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/journal/tools/:id", requireAuth, async (req, res) => {
    try {
      console.log('[routes] PATCH /api/journal/tools/:id called');
      console.log('[routes] req.params.id:', req.params.id);
      console.log('[routes] req.body:', req.body);
      
      const { title, sentence } = req.body;
      const data: any = {};
      if (title !== undefined) data.title = title;
      if (sentence !== undefined) data.sentence = sentence;
      
      console.log('[routes] Updating with data:', data);
      const tool = await storage.updateJournalTool(req.params.id, data);
      console.log('[routes] Update result:', tool);
      
      if (!tool) {
        res.status(404).json({ message: "Herramienta no encontrada" });
        return;
      }
      res.json(tool);
    } catch (error: any) {
      console.error('[routes] PATCH error:', error);
      res.status(500).json({ message: error.message });
    }
  });

  // Journal - Thoughts
  app.get("/api/journal/thoughts", requireAuth, async (req, res) => {
    try {
      const skillId = req.query.skillId as string | undefined;
      const areaId = req.query.areaId as string | undefined;
      const projectId = req.query.projectId as string | undefined;
      console.log("[GET /api/journal/thoughts]", { userId: req.userId, skillId, areaId, projectId });

      const thoughts = await storage.getJournalThoughts(req.userId!);
      console.log("[GET /api/journal/thoughts] Total thoughts:", thoughts.length);

      let filtered = thoughts;
      if (skillId) {
        filtered = thoughts.filter(t => t.skillId === skillId);
      } else if (areaId || projectId) {
        const scopeSkillIds = new Set(await storage.getAllSkillIdsInScope({ areaId, projectId }));
        filtered = thoughts.filter(t => t.skillId != null && scopeSkillIds.has(t.skillId));
      }
      console.log("[GET /api/journal/thoughts] Filtered thoughts:", filtered.length, "for skillId:", skillId, "areaId:", areaId, "projectId:", projectId);

      res.json(filtered);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/journal/thoughts", requireAuth, async (req, res) => {
    try {
      console.log("[POST /api/journal/thoughts]", {
        userId: req.userId,
        body: req.body,
      });
      
      const data = { ...req.body, userId: req.userId };
      console.log("[POST /api/journal/thoughts] Data to validate:", data);
      
      const validated = insertJournalThoughtSchema.parse(data);
      console.log("[POST /api/journal/thoughts] Validated:", validated);
      
      const thought = await storage.createJournalThought(validated);
      console.log("[POST /api/journal/thoughts] Created:", thought);
      
      res.status(201).json(thought);
    } catch (error: any) {
      console.error("[POST /api/journal/thoughts] Error:", error.message);
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.delete("/api/journal/thoughts/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteJournalThought(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/journal/thoughts/:id", requireAuth, async (req, res) => {
    try {
      const { title, sentence } = req.body;
      const data: any = {};
      if (title !== undefined) data.title = title;
      if (sentence !== undefined) data.sentence = sentence;
      
      const thought = await storage.updateJournalThought(req.params.id, data);
      
      if (!thought) {
        res.status(404).json({ message: "Pensamiento no encontrado" });
        return;
      }
      res.json(thought);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - Values
  app.get("/api/profile/values", requireAuth, async (req, res) => {
    try {
      const values = await storage.getProfileValues(req.userId!);
      res.json(values);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/values", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertProfileValueSchema.parse(data);
      const value = await storage.createProfileValue(validated);
      res.status(201).json(value);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/values/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileValue(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Value not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este valor" });
        return;
      }
      const updated = await storage.updateProfileValue(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/values/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileValue(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Value not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar este valor" });
        return;
      }
      await storage.deleteProfileValue(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - Likes
  app.get("/api/profile/likes", requireAuth, async (req, res) => {
    try {
      const likes = await storage.getProfileLikes(req.userId!);
      res.json(likes);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/likes", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertProfileLikeSchema.parse(data);
      const like = await storage.createProfileLike(validated);
      res.status(201).json(like);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/likes/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileLike(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Like not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este gusto" });
        return;
      }
      const updated = await storage.updateProfileLike(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/likes/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileLike(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Like not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar este gusto" });
        return;
      }
      await storage.deleteProfileLike(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - Missions
  app.get("/api/profile/missions", requireAuth, async (req, res) => {
    try {
      const missions = await storage.getProfileMissions(req.userId!);
      res.json(missions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/missions", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertProfileMissionSchema.parse(data);
      const mission = await storage.createProfileMission(validated);
      res.status(201).json(mission);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/missions/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileMissionEntry(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Mission not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta misión" });
        return;
      }
      const updated = await storage.updateProfileMission(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/missions/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileMissionEntry(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Mission not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta misión" });
        return;
      }
      await storage.deleteProfileMission(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - About
  app.get("/api/profile/about", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileAboutEntries(req.userId!);
      res.json(entries);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/about", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertProfileAboutEntrySchema.parse(data);
      const entry = await storage.createProfileAboutEntry(validated);
      res.status(201).json(entry);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/about/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileAboutEntry(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "About entry not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta entrada" });
        return;
      }
      const updated = await storage.updateProfileAboutEntry(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/about/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileAboutEntry(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "About entry not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta entrada" });
        return;
      }
      await storage.deleteProfileAboutEntry(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - Concepts (los nombres siempre se guardan en mayúscula)
  app.get("/api/profile/concepts", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileConcepts(req.userId!);
      res.json(entries);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/concepts", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      if (typeof data.name === "string") data.name = data.name.toUpperCase();
      const validated = insertProfileConceptSchema.parse(data);
      const entry = await storage.createProfileConcept(validated);
      res.status(201).json(entry);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/concepts/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileConcept(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Concept not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta entrada" });
        return;
      }
      const data = { ...req.body };
      if (typeof data.name === "string") data.name = data.name.toUpperCase();
      const updated = await storage.updateProfileConcept(req.params.id, data);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/concepts/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileConcept(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Concept not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta entrada" });
        return;
      }
      await storage.deleteProfileConcept(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - Limiting Beliefs (los nombres siempre se guardan en mayúscula)
  app.get("/api/profile/limiting-beliefs", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileLimitingBeliefs(req.userId!);
      res.json(entries);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/limiting-beliefs", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      if (typeof data.name === "string") data.name = data.name.toUpperCase();
      const validated = insertProfileLimitingBeliefSchema.parse(data);
      const entry = await storage.createProfileLimitingBelief(validated);
      res.status(201).json(entry);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/limiting-beliefs/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileLimitingBelief(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Limiting belief not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta entrada" });
        return;
      }
      const data = { ...req.body };
      if (typeof data.name === "string") data.name = data.name.toUpperCase();
      const updated = await storage.updateProfileLimitingBelief(req.params.id, data);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/limiting-beliefs/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileLimitingBelief(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Limiting belief not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta entrada" });
        return;
      }
      await storage.deleteProfileLimitingBelief(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Home Needs - cross-device sync
  const HOME_NEEDS_STORAGE_NAME = "__home_needs_tasks__";

  function sanitizeHomeNeedsTasks(input: unknown): Array<{
    id: number;
    icon: string;
    name: string;
    freq: string;
    periodDays: number;
    lastDone: number;
    btnText: string;
    illo: string;
  }> {
    if (!Array.isArray(input)) return [];

    return input
      .map((item) => {
        const task = item as Record<string, unknown>;
        if (
          typeof task.id !== "number" ||
          typeof task.icon !== "string" ||
          typeof task.name !== "string" ||
          typeof task.freq !== "string" ||
          typeof task.periodDays !== "number" ||
          typeof task.lastDone !== "number" ||
          typeof task.btnText !== "string" ||
          typeof task.illo !== "string"
        ) {
          return null;
        }

        return {
          id: task.id,
          icon: task.icon,
          name: task.name,
          freq: task.freq,
          periodDays: task.periodDays,
          lastDone: task.lastDone,
          btnText: task.btnText,
          illo: task.illo,
        };
      })
      .filter((task): task is {
        id: number;
        icon: string;
        name: string;
        freq: string;
        periodDays: number;
        lastDone: number;
        btnText: string;
        illo: string;
      } => task !== null);
  }

  app.get("/api/home-needs/tasks", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === HOME_NEEDS_STORAGE_NAME);

      if (!storageEntry) {
        res.json([]);
        return;
      }

      let parsed: unknown = [];
      try {
        parsed = JSON.parse(storageEntry.description || "[]");
      } catch {
        parsed = [];
      }

      res.json(sanitizeHomeNeedsTasks(parsed));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/home-needs/tasks", requireAuth, async (req, res) => {
    try {
      const tasks = sanitizeHomeNeedsTasks(req.body?.tasks);
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === HOME_NEEDS_STORAGE_NAME);

      if (storageEntry) {
        const updated = await storage.updateProfileAboutEntry(storageEntry.id, {
          description: JSON.stringify(tasks),
        });
        res.json({ ok: true, id: updated?.id ?? storageEntry.id });
        return;
      }

      const created = await storage.createProfileAboutEntry({
        userId: req.userId!,
        name: HOME_NEEDS_STORAGE_NAME,
        description: JSON.stringify(tasks),
      });
      res.json({ ok: true, id: created.id });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Clothing Inventory - cross-device sync
  const CLOTHING_INVENTORY_STORAGE_NAME = "__clothing_inventory_items__";

  function sanitizeClothingItems(input: unknown): Array<{
    id: number;
    name: string;
    type: string;
    color: string;
    status: "have" | "missing";
    style: "deporte" | "casual" | "salida" | "entrecasa";
    comfort: number;
    condition: number;
    styleScore: number;
  }> {
    if (!Array.isArray(input)) return [];

    const isValidRating = (v: unknown): v is number =>
      typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

    return input
      .map((item) => {
        const clothing = item as Record<string, unknown>;
        if (
          typeof clothing.id !== "number" ||
          typeof clothing.name !== "string" ||
          typeof clothing.type !== "string" ||
          typeof clothing.color !== "string" ||
          (clothing.status !== "have" && clothing.status !== "missing")
        ) {
          return null;
        }

        // "style", "comfort", "condition" and "styleScore" are additive on top of
        // the original schema — default them instead of dropping the item, so
        // prendas saved before these fields existed still load.
        const style =
          clothing.style === "deporte" || clothing.style === "casual" || clothing.style === "salida" || clothing.style === "entrecasa"
            ? clothing.style
            : "casual";
        const comfort = isValidRating(clothing.comfort) ? clothing.comfort : 3;
        const condition = isValidRating(clothing.condition) ? clothing.condition : 3;
        const styleScore = isValidRating(clothing.styleScore) ? clothing.styleScore : 3;

        return {
          id: clothing.id,
          name: clothing.name,
          type: clothing.type,
          color: clothing.color,
          status: clothing.status,
          style,
          comfort,
          condition,
          styleScore,
        };
      })
      .filter((item): item is {
        id: number;
        name: string;
        type: string;
        color: string;
        status: "have" | "missing";
        style: "deporte" | "casual" | "salida" | "entrecasa";
        comfort: number;
        condition: number;
        styleScore: number;
      } => item !== null);
  }

  app.get("/api/clothing-inventory/items", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === CLOTHING_INVENTORY_STORAGE_NAME);

      if (!storageEntry) {
        res.json([]);
        return;
      }

      let parsed: unknown = [];
      try {
        parsed = JSON.parse(storageEntry.description || "[]");
      } catch {
        parsed = [];
      }

      res.json(sanitizeClothingItems(parsed));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/clothing-inventory/items", requireAuth, async (req, res) => {
    try {
      const items = sanitizeClothingItems(req.body?.items);
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === CLOTHING_INVENTORY_STORAGE_NAME);

      if (storageEntry) {
        const updated = await storage.updateProfileAboutEntry(storageEntry.id, {
          description: JSON.stringify(items),
        });
        res.json({ ok: true, id: updated?.id ?? storageEntry.id });
        return;
      }

      const created = await storage.createProfileAboutEntry({
        userId: req.userId!,
        name: CLOTHING_INVENTORY_STORAGE_NAME,
        description: JSON.stringify(items),
      });
      res.json({ ok: true, id: created.id });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // House Inventory - cross-device sync (shared by the "Inventario" and "Lista de
  // prioridades" tabs inside the home-needs modal)
  const HOUSE_INVENTORY_STORAGE_NAME = "__house_inventory_items__";

  // Only for migrating items saved under the old fine-grained "type" catalog
  // (before the client replaced it with a flat "group" category picker) -- lets
  // old data recover its category on the next GET instead of getting dropped.
  const HOUSE_LEGACY_TYPE_TO_GROUP: Record<string, string> = {
    ollas: "Cocina",
    vajilla: "Cocina",
    cubiertos: "Cocina",
    electrodomesticos: "Cocina",
    heladera: "Cocina",
    sofa: "Living y Comedor",
    mesa: "Living y Comedor",
    tv: "Living y Comedor",
    decoracion: "Living y Comedor",
    iluminacion: "Living y Comedor",
    cama: "Dormitorio",
    ropadecama: "Dormitorio",
    placard: "Dormitorio",
    toallas: "Baño",
    ducha: "Baño",
    higiene: "Baño",
    lavarropa: "Lavadero",
    limpieza: "Lavadero",
    balde: "Lavadero",
    espejo: "Pasillo",
    perchero: "Pasillo",
    plantas: "Patio",
    parrilla: "Patio",
    reposera: "Patio",
    otro: "Otros",
  };

  function sanitizeHouseItems(input: unknown): Array<{
    id: number;
    name: string;
    emoji: string;
    group: string;
    status: "have" | "missing";
    utility: number;
    condition: number;
    importance: number;
  }> {
    if (!Array.isArray(input)) return [];

    const isValidRating = (v: unknown): v is number =>
      typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

    return input
      .map((item) => {
        const house = item as Record<string, unknown>;
        // "group" replaces the old fine-grained "type" catalog -- still just a
        // free-form string here, the client owns the fixed set of valid categories.
        const group = typeof house.group === "string" ? house.group : HOUSE_LEGACY_TYPE_TO_GROUP[String(house.type)];

        if (
          typeof house.id !== "number" ||
          typeof house.name !== "string" ||
          typeof group !== "string" ||
          (house.status !== "have" && house.status !== "missing")
        ) {
          return null;
        }

        const utility = isValidRating(house.utility) ? house.utility : 3;
        const condition = isValidRating(house.condition) ? house.condition : 3;
        const importance = isValidRating(house.importance) ? house.importance : 3;
        // "emoji" is additive on top of the original schema -- default to a generic
        // box so items saved before this field existed still round-trip cleanly.
        const emoji = typeof house.emoji === "string" && house.emoji.trim() ? house.emoji.trim() : "📦";

        return {
          id: house.id,
          name: house.name,
          emoji,
          group,
          status: house.status,
          utility,
          condition,
          importance,
        };
      })
      .filter((item): item is {
        id: number;
        name: string;
        emoji: string;
        group: string;
        status: "have" | "missing";
        utility: number;
        condition: number;
        importance: number;
      } => item !== null);
  }

  app.get("/api/house-inventory/items", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === HOUSE_INVENTORY_STORAGE_NAME);

      if (!storageEntry) {
        res.json([]);
        return;
      }

      let parsed: unknown = [];
      try {
        parsed = JSON.parse(storageEntry.description || "[]");
      } catch {
        parsed = [];
      }

      res.json(sanitizeHouseItems(parsed));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/house-inventory/items", requireAuth, async (req, res) => {
    try {
      const items = sanitizeHouseItems(req.body?.items);
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === HOUSE_INVENTORY_STORAGE_NAME);

      if (storageEntry) {
        const updated = await storage.updateProfileAboutEntry(storageEntry.id, {
          description: JSON.stringify(items),
        });
        res.json({ ok: true, id: updated?.id ?? storageEntry.id });
        return;
      }

      const created = await storage.createProfileAboutEntry({
        userId: req.userId!,
        name: HOUSE_INVENTORY_STORAGE_NAME,
        description: JSON.stringify(items),
      });
      res.json({ ok: true, id: created.id });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // House Repairs - cross-device sync (the "Lista de arreglos" tab inside the
  // home-needs modal)
  const HOUSE_REPAIRS_STORAGE_NAME = "__house_repairs_items__";

  function sanitizeHouseRepairs(input: unknown): Array<{
    id: number;
    text: string;
    done: boolean;
  }> {
    if (!Array.isArray(input)) return [];

    return input
      .map((item) => {
        const repair = item as Record<string, unknown>;
        if (typeof repair.id !== "number" || typeof repair.text !== "string" || typeof repair.done !== "boolean") {
          return null;
        }

        return { id: repair.id, text: repair.text, done: repair.done };
      })
      .filter((item): item is { id: number; text: string; done: boolean } => item !== null);
  }

  app.get("/api/house-repairs/items", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === HOUSE_REPAIRS_STORAGE_NAME);

      if (!storageEntry) {
        res.json([]);
        return;
      }

      let parsed: unknown = [];
      try {
        parsed = JSON.parse(storageEntry.description || "[]");
      } catch {
        parsed = [];
      }

      res.json(sanitizeHouseRepairs(parsed));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/house-repairs/items", requireAuth, async (req, res) => {
    try {
      const items = sanitizeHouseRepairs(req.body?.items);
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === HOUSE_REPAIRS_STORAGE_NAME);

      if (storageEntry) {
        const updated = await storage.updateProfileAboutEntry(storageEntry.id, {
          description: JSON.stringify(items),
        });
        res.json({ ok: true, id: updated?.id ?? storageEntry.id });
        return;
      }

      const created = await storage.createProfileAboutEntry({
        userId: req.userId!,
        name: HOUSE_REPAIRS_STORAGE_NAME,
        description: JSON.stringify(items),
      });
      res.json({ ok: true, id: created.id });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Logros cargados a mano desde la tab "Logros" del Journal (mantener apretado el fondo).
  // Mismo almacenamiento que las reparaciones: un JSON dentro de un profile_about_entry.
  const MANUAL_ACHIEVEMENTS_STORAGE_NAME = "__manual_achievements__";

  type ManualAchievement = { id: string; emoji: string; title: string; detail: string; date: string };

  function sanitizeManualAchievements(input: unknown): ManualAchievement[] {
    if (!Array.isArray(input)) return [];

    return input
      .map((item) => {
        const a = item as Record<string, unknown>;
        if (typeof a.id !== "string" || typeof a.title !== "string" || !a.title.trim()) return null;
        return {
          id: a.id,
          emoji: typeof a.emoji === "string" && a.emoji.trim() ? a.emoji : "🏅",
          title: a.title,
          detail: typeof a.detail === "string" ? a.detail : "",
          date: typeof a.date === "string" ? a.date : "",
        };
      })
      .filter((item): item is ManualAchievement => item !== null);
  }

  app.get("/api/manual-achievements", requireAuth, async (req, res) => {
    try {
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === MANUAL_ACHIEVEMENTS_STORAGE_NAME);

      if (!storageEntry) {
        res.json([]);
        return;
      }

      let parsed: unknown = [];
      try {
        parsed = JSON.parse(storageEntry.description || "[]");
      } catch {
        parsed = [];
      }

      res.json(sanitizeManualAchievements(parsed));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/manual-achievements", requireAuth, async (req, res) => {
    try {
      const items = sanitizeManualAchievements(req.body?.items);
      const entries = await storage.getProfileAboutEntries(req.userId!);
      const storageEntry = entries.find((entry) => entry.name === MANUAL_ACHIEVEMENTS_STORAGE_NAME);

      if (storageEntry) {
        await storage.updateProfileAboutEntry(storageEntry.id, {
          description: JSON.stringify(items),
        });
      } else {
        await storage.createProfileAboutEntry({
          userId: req.userId!,
          name: MANUAL_ACHIEVEMENTS_STORAGE_NAME,
          description: JSON.stringify(items),
        });
      }
      res.json(items);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - Experiences
  app.get("/api/profile/experiences", requireAuth, async (req, res) => {
    try {
      const experiences = await storage.getProfileExperiences(req.userId!);
      res.json(experiences);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/experiences", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertProfileExperienceSchema.parse(data);
      const experience = await storage.createProfileExperience(validated);
      res.status(201).json(experience);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/experiences/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileExperience(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Experience not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta experiencia" });
        return;
      }
      const updated = await storage.updateProfileExperience(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/experiences/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileExperience(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Experience not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta experiencia" });
        return;
      }
      await storage.deleteProfileExperience(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Profile - Contributions
  app.get("/api/profile/contributions", requireAuth, async (req, res) => {
    try {
      const contributions = await storage.getProfileContributions(req.userId!);
      res.json(contributions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/profile/contributions", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertProfileContributionSchema.parse(data);
      const contribution = await storage.createProfileContribution(validated);
      res.status(201).json(contribution);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/profile/contributions/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileContribution(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Contribution not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar esta contribución" });
        return;
      }
      const updated = await storage.updateProfileContribution(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/profile/contributions/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getProfileContribution(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Contribution not found" });
        return;
      }
      if (existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar esta contribución" });
        return;
      }
      await storage.deleteProfileContribution(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get experiences filtered by source (area or project)
  app.get("/api/profile/experiences/by-source/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      const experiences = await storage.getProfileExperiencesBySource(req.userId!, type, sourceId);
      res.json(experiences);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Get contributions filtered by source (area or project)
  app.get("/api/profile/contributions/by-source/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      const contributions = await storage.getProfileContributionsBySource(req.userId!, type, sourceId);
      res.json(contributions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Source Descriptions CRUD
  app.get("/api/source-descriptions/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      const descriptions = await storage.getSourceDescriptions(req.userId!, type, sourceId);
      res.json(descriptions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/source-descriptions", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSourceDescriptionSchema.parse(data);
      const description = await storage.createSourceDescription(validated);
      res.status(201).json(description);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-descriptions/:id", requireAuth, async (req, res) => {
    try {
      const updated = await storage.updateSourceDescription(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Source description not found" });
        return;
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-descriptions/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteSourceDescription(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Source Growth CRUD
  app.get("/api/source-growth/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      const growth = await storage.getSourceGrowth(req.userId!, type, sourceId);
      res.json(growth);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/source-growth", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSourceGrowthSchema.parse(data);
      const growth = await storage.createSourceGrowth(validated);
      res.status(201).json(growth);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-growth/:id", requireAuth, async (req, res) => {
    try {
      const updated = await storage.updateSourceGrowth(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Source growth not found" });
        return;
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-growth/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteSourceGrowth(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Source Objectives CRUD
  app.get("/api/source-objectives/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      const objectives = await storage.getSourceObjectives(req.userId!, type, sourceId);
      res.json(objectives);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/source-objectives", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSourceObjectiveSchema.parse(data);
      const objective = await storage.createSourceObjective(validated);
      res.status(201).json(objective);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-objectives/:id", requireAuth, async (req, res) => {
    try {
      const updated = await storage.updateSourceObjective(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Source objective not found" });
        return;
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-objectives/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteSourceObjective(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Source Beliefs CRUD
  app.get("/api/source-beliefs/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      const beliefs = await storage.getSourceBeliefs(req.userId!, type, sourceId);
      res.json(beliefs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/source-beliefs", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSourceBeliefSchema.parse(data);
      const belief = await storage.createSourceBelief(validated);
      res.status(201).json(belief);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-beliefs/:id", requireAuth, async (req, res) => {
    try {
      const updated = await storage.updateSourceBelief(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Source belief not found" });
        return;
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-beliefs/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteSourceBelief(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Source Vision CRUD
  app.get("/api/source-vision/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      const vision = await storage.getSourceVision(req.userId!, type, sourceId);
      res.json(vision);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/source-vision", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSourceVisionSchema.parse(data);
      const vision = await storage.createSourceVision(validated);
      res.status(201).json(vision);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-vision/:id", requireAuth, async (req, res) => {
    try {
      const updated = await storage.updateSourceVision(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Source vision not found" });
        return;
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-vision/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteSourceVision(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Source Powers CRUD
  app.get("/api/source-powers/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      // "none": poderes sueltos, sin área ni proyecto (sección "+ poderes").
      if (type === "none") {
        res.json(await storage.getUnassignedSourcePowers(req.userId!));
        return;
      }
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area', 'project' or 'none'" });
        return;
      }
      const powers = await storage.getSourcePowers(req.userId!, type, sourceId);
      res.json(powers || []);
    } catch (error: any) {
      console.error("[GET /api/source-powers/:type/:sourceId] Error:", error);
      res.status(500).json({ message: error.message || "Failed to fetch powers" });
    }
  });

  app.post("/api/source-powers", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSourcePowersSchema.parse(data);
      const power = await storage.createSourcePower(validated);
      res.status(201).json(power);
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-powers/:id", requireAuth, async (req, res) => {
    try {
      const updated = await storage.updateSourcePower(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Source power not found" });
        return;
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-powers/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteSourcePower(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Source Bugs CRUD
  app.get("/api/source-bugs/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
        return;
      }
      // ?kind=acierto trae los aciertos; sin kind (o kind=error), los errores de siempre.
      const kind = req.query.kind === "acierto" ? "acierto" : "error";
      const bugs = await storage.getSourceBugs(req.userId!, type, sourceId);
      res.json(bugs.filter((bug) => (bug.kind ?? "error") === kind));
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch bugs" });
    }
  });

  app.post("/api/source-bugs", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSourceBugSchema.parse(data);
      const bug = await storage.createSourceBug(validated);
      // Todos los errores en el mismo lugar: el del Journal también es error de nodo del área/quest.
      if (bug.kind === "error") {
        try {
          await storage.ensureBugNodeError(bug.id);
        } catch (linkError) {
          console.error("[POST /api/source-bugs] node error link:", linkError);
        }
      }
      // Las estrategias escritas al crear el error/acierto van a la tab Estrategias del Journal;
      // las recién agregadas vuelven en newStrategies para su pop-up "¡Nueva estrategia!".
      let newStrategies: string[] = [];
      try {
        newStrategies = await addAciertoStrategiesToJournal(req.userId!, [bug.accion, ...(bug.estrategias ?? [])], null);
      } catch (strategyError) {
        console.error("[POST /api/source-bugs] Journal strategy error:", strategyError);
      }
      // Un error (o acierto) nuevo queda registrado como nodo SideQuest en su área/proyecto.
      try {
        await createLoggedSideQuestNode(
          { areaId: bug.areaId, projectId: bug.projectId },
          req.userId!,
          bug.kind === "acierto" ? "Detecté un acierto" : "Detecté un error",
          false,
          bugNodeDescription(bug.nombre, bug.accion),
        );
      } catch (sideQuestError) {
        console.error("[POST /api/source-bugs] SideQuest node error:", sideQuestError);
      }
      res.status(201).json({ ...bug, newStrategies });
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-bugs/:id", requireAuth, async (req, res) => {
    try {
      const updated = await storage.updateSourceBug(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Source bug not found" });
        return;
      }
      await storage.syncBugToNodeErrors(updated);
      if (updated.kind === "acierto" && (Array.isArray(req.body?.estrategias) || typeof req.body?.accion === "string")) {
        try {
          await addAciertoStrategiesToJournal(req.userId!, [updated.accion, ...(updated.estrategias ?? [])], null);
        } catch (strategyError) {
          console.error("[PATCH /api/source-bugs/:id] Journal strategy error:", strategyError);
        }
      }
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-bugs/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteNodeErrorsOfBug(req.params.id);
      await storage.deleteSourceBug(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/source-bugs/:id/records", requireAuth, async (req, res) => {
    try {
      const { marcarDebugueado, aprendizajeDetalle, ...body } = req.body ?? {};
      const data = { ...body, bugId: req.params.id, userId: req.userId };
      const validated = insertSourceBugRecordSchema.parse(data);

      const bugBefore = await storage.getSourceBug(req.params.id);
      if (!bugBefore || bugBefore.userId !== req.userId) {
        res.status(404).json({ message: "Source bug not found" });
        return;
      }
      // "Debugueado" elegido en el registro: queda marcado antes de recalcular con el registro.
      if (marcarDebugueado === true && bugBefore.manualDebugueado !== 1) {
        await storage.updateSourceBug(req.params.id, { manualDebugueado: 1 });
      }

      const effectiveSkillIds = Array.from(new Set(
        (validated.skillIds && validated.skillIds.length > 0
          ? validated.skillIds
          : validated.skillId ? [validated.skillId] : [])
      ));

      if (effectiveSkillIds.length > 0) {
        // Los skills linkeados pueden pertenecer a cualquier área/proyecto, no solo
        // al del bug: un bug puede disparar patrones que se resuelven practicando
        // skills de otra área.
        for (const skillId of effectiveSkillIds) {
          const linkedSkill = await storage.getGlobalSkill(skillId);
          if (!linkedSkill || linkedSkill.userId !== req.userId) {
            res.status(400).json({ message: "Skill link inválido" });
            return;
          }
        }
      }

      const record = await storage.createSourceBugRecord({
        ...validated,
        skillId: effectiveSkillIds[0] ?? null,
        skillIds: effectiveSkillIds,
      });

      // Cada registro queda como nodo SideQuest en el área/proyecto del error; el aprendizaje
      // nuevo (si hay) va al Journal colgado de ese nodo.
      let sideQuestSkillId: string | null = null;
      try {
        sideQuestSkillId = await createLoggedSideQuestNode(
          { areaId: bugBefore.areaId, projectId: bugBefore.projectId },
          req.userId!,
          `${bugBefore.nombre}: registro`,
        );
      } catch (sideQuestError) {
        console.error("[POST /api/source-bugs/:id/records] SideQuest node error:", sideQuestError);
      }
      const aprendizajeTitle = typeof validated.aprendizaje === "string" ? validated.aprendizaje.trim() : "";
      if (aprendizajeTitle) {
        await storage.createJournalLearning({
          userId: req.userId!,
          skillId: sideQuestSkillId,
          title: aprendizajeTitle,
          sentence: typeof aprendizajeDetalle === "string" ? aprendizajeDetalle.trim() : "",
        } as any);
      }
      let newStrategy: string | null = null;
      if (validated.resultado === "victoria" || bugBefore.kind === "acierto") {
        try {
          newStrategy = await addVictoryStrategyToJournal(req.userId!, validated.estrategia, sideQuestSkillId);
        } catch (strategyError) {
          console.error("[POST /api/source-bugs/:id/records] Journal strategy error:", strategyError);
        }
      }

      const bugAfter = await storage.getSourceBug(req.params.id);
      const bugProgress = {
        bugName: bugBefore.nombre,
        victoryCountBefore: bugBefore.victoryCount,
        victoryCountAfter: bugAfter?.victoryCount ?? bugBefore.victoryCount,
        statusBefore: bugBefore.status,
        statusAfter: bugAfter?.status ?? bugBefore.status,
      };

      if (effectiveSkillIds.length === 0) {
        res.status(201).json({ ...record, bugProgress, newStrategy });
        return;
      }

      const xpAmount = 10;
      const xpAwards = [];
      for (const skillId of effectiveSkillIds) {
        const linkedSkillBefore = await storage.getGlobalSkill(skillId);
        if (!linkedSkillBefore || linkedSkillBefore.userId !== req.userId) continue;

        const updatedSkill = await storage.addXpToGlobalSkill(skillId, xpAmount);

        xpAwards.push({
          xpAmount,
          skillId,
          skillName: linkedSkillBefore.name,
          areaId: linkedSkillBefore.areaId,
          xpBefore: linkedSkillBefore.currentXp,
          xpAfter: updatedSkill?.currentXp ?? linkedSkillBefore.currentXp + xpAmount,
          xpMax: linkedSkillBefore.goalXp,
          level: linkedSkillBefore.level,
        });
      }

      res.status(201).json({
        ...record,
        bugProgress,
        newStrategy,
        xpAwards,
        xpAward: xpAwards[0] ?? null,
      });
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/source-bug-records/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getSourceBugRecord(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Source bug record not found" });
        return;
      }

      if (existing.userId && existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para modificar este registro" });
        return;
      }

      const bug = await storage.getSourceBug(existing.bugId);
      if (!bug || bug.userId !== req.userId) {
        res.status(404).json({ message: "Source bug not found" });
        return;
      }

      const hasSkillInPayload = Object.prototype.hasOwnProperty.call(req.body, "skillIds")
        || Object.prototype.hasOwnProperty.call(req.body, "skillId");
      const oldSkillIds = Array.isArray(existing.skillIds) && existing.skillIds.length > 0
        ? existing.skillIds
        : existing.skillId ? [existing.skillId] : [];
      let nextSkillIds = oldSkillIds;

      if (hasSkillInPayload) {
        if (Array.isArray(req.body.skillIds)) {
          nextSkillIds = Array.from(new Set(req.body.skillIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)));
        } else if (typeof req.body.skillId === "string") {
          const trimmedSkillId = req.body.skillId.trim();
          nextSkillIds = trimmedSkillId.length > 0 ? [trimmedSkillId] : [];
        } else {
          nextSkillIds = req.body.skillId ? [String(req.body.skillId)] : [];
        }
      }

      if (hasSkillInPayload && nextSkillIds.length > 0) {
        // Igual que al crear: el skill linkeado puede ser de cualquier área/proyecto.
        for (const skillId of nextSkillIds) {
          const linkedSkill = await storage.getGlobalSkill(skillId);
          if (!linkedSkill || linkedSkill.userId !== req.userId) {
            res.status(400).json({ message: "Skill link inválido" });
            return;
          }
        }
      }

      const { marcarDebugueado, aprendizajeDetalle, ...recordBody } = req.body ?? {};
      if (typeof marcarDebugueado === "boolean" && (bug.manualDebugueado === 1) !== marcarDebugueado) {
        await storage.updateSourceBug(existing.bugId, { manualDebugueado: marcarDebugueado ? 1 : 0 });
      }
      // Aprendizaje agregado recién al editar: también va al Journal.
      const nextAprendizaje = typeof recordBody.aprendizaje === "string" ? recordBody.aprendizaje.trim() : "";
      if (nextAprendizaje && !existing.aprendizaje) {
        await storage.createJournalLearning({
          userId: req.userId!,
          skillId: null,
          title: nextAprendizaje,
          sentence: typeof aprendizajeDetalle === "string" ? aprendizajeDetalle.trim() : "",
        } as any);
      }

      const updatePayload = hasSkillInPayload
        ? { ...recordBody, skillId: nextSkillIds[0] ?? null, skillIds: nextSkillIds }
        : recordBody;

      const updated = await storage.updateSourceBugRecord(req.params.id, updatePayload);
      if (!updated) {
        res.status(404).json({ message: "Source bug record not found" });
        return;
      }

      const bugAfter = await storage.getSourceBug(existing.bugId);
      const bugProgress = {
        bugName: bug.nombre,
        victoryCountBefore: bug.victoryCount,
        victoryCountAfter: bugAfter?.victoryCount ?? bug.victoryCount,
        statusBefore: bug.status,
        statusAfter: bugAfter?.status ?? bug.status,
      };

      const xpAwards: Array<{
        xpAmount: number;
        skillId: string;
        skillName: string;
        areaId?: string | null;
        xpBefore: number;
        xpAfter: number;
        xpMax?: number | null;
        level?: number;
      }> = [];

      if (hasSkillInPayload) {
        const removedSkillIds = oldSkillIds.filter((id) => !nextSkillIds.includes(id));
        const addedSkillIds = nextSkillIds.filter((id) => !oldSkillIds.includes(id));

        for (const skillId of removedSkillIds) {
          const oldSkill = await storage.getGlobalSkill(skillId);
          if (oldSkill && oldSkill.userId === req.userId) {
            await storage.addXpToGlobalSkill(skillId, -10);
          }
        }

        for (const skillId of addedSkillIds) {
          const nextSkillBefore = await storage.getGlobalSkill(skillId);
          if (nextSkillBefore && nextSkillBefore.userId === req.userId) {
            const updatedNextSkill = await storage.addXpToGlobalSkill(skillId, 10);
            xpAwards.push({
              xpAmount: 10,
              skillId,
              skillName: nextSkillBefore.name,
              areaId: nextSkillBefore.areaId,
              xpBefore: nextSkillBefore.currentXp,
              xpAfter: updatedNextSkill?.currentXp ?? nextSkillBefore.currentXp + 10,
              xpMax: nextSkillBefore.goalXp,
              level: nextSkillBefore.level,
            });
          }
        }
      }

      res.json({ ...updated, bugProgress, ...(xpAwards.length > 0 ? { xpAwards, xpAward: xpAwards[0] } : {}) });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/source-bug-records/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getSourceBugRecord(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Source bug record not found" });
        return;
      }

      if (existing.userId && existing.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar este registro" });
        return;
      }

      const existingSkillIds = Array.isArray(existing.skillIds) && existing.skillIds.length > 0
        ? existing.skillIds
        : existing.skillId ? [existing.skillId] : [];

      for (const skillId of existingSkillIds) {
        const linkedSkill = await storage.getGlobalSkill(skillId);
        if (linkedSkill && linkedSkill.userId === req.userId) {
          await storage.addXpToGlobalSkill(skillId, -10);
        }
      }

      await storage.deleteSourceBugRecord(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Node Errors -- tab "Errores" del nodo (a diferencia de los bugs, viven por nodo, no por
  // área/proyecto: no hay XP linkeada, solo una barra de 0-50 en pasos de 10).
  // Sin :skillId -- todos los errores del usuario, para la tab "Errores" del Journal/Quest
  // Diary (que los agrupa por área/proyecto vía el skillId de cada uno).
  app.get("/api/node-errors", requireAuth, async (req, res) => {
    try {
      const errors = await storage.getAllNodeErrors(req.userId!);
      res.json(errors);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch node errors" });
    }
  });

  app.get("/api/node-errors/:skillId", requireAuth, async (req, res) => {
    try {
      // areaId/projectId opcionales -- el área/proyecto activo del nodo, para traer también los
      // errores cargados directo ahí (sin nodo) desde el Journal.
      const areaId = typeof req.query.areaId === "string" ? req.query.areaId : undefined;
      const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
      const errors = await storage.getNodeErrors(req.userId!, req.params.skillId, { areaId, projectId });
      res.json(errors);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Failed to fetch node errors" });
    }
  });

  app.post("/api/node-errors", requireAuth, async (req, res) => {
    try {
      // Sin nodo, área ni proyecto también vale: es un error "suelto" (cargado desde el modal de
      // feedback de una tarea de "Tareas de hoy"), que se lista en la sección "+ errores".
      const { accion, desc, categoria, barMode, reflexiones } = req.body ?? {};
      const validated = insertNodeErrorSchema.parse({ ...req.body, userId: req.userId });
      const created = await storage.createNodeError(validated);
      // Todos los errores en el mismo lugar: con nodo o área/quest, queda ya en la tab Errores del
      // Journal (sin esperar a confirmarlo). Los campos del Journal (estrategia, descripción,
      // categoría, barra, reflexión) vienen del feedback.
      let bugId: string | null = null;
      try {
        bugId = await storage.ensureNodeErrorBug(created.id, {
          ...(typeof accion === "string" ? { accion } : {}),
          ...(typeof desc === "string" && desc ? { desc } : {}),
          ...(["", "ups", "stretch", "alto-riesgo", "aha"].includes(categoria) ? { categoria } : {}),
          ...(["victorias", "ved", "ninguna"].includes(barMode) ? { barMode } : {}),
          ...(Array.isArray(reflexiones) ? { reflexiones } : {}),
        });
      } catch (linkError) {
        console.error("[POST /api/node-errors] bug link:", linkError);
      }
      // Las estrategias escritas al crear el error van a la tab Estrategias del Journal (pop-up
      // "¡Nueva estrategia!" en el cliente con newStrategies).
      let newStrategies: string[] = [];
      try {
        newStrategies = await addAciertoStrategiesToJournal(req.userId!, [accion, ...(created.estrategias ?? [])], created.skillId ?? null);
      } catch (strategyError) {
        console.error("[POST /api/node-errors] Journal strategy error:", strategyError);
      }
      res.status(201).json({ ...created, ...(bugId ? { bugId } : {}), newStrategies });
    } catch (error: any) {
      const validationError = fromError(error);
      res.status(400).json({ message: validationError.toString() });
    }
  });

  app.patch("/api/node-errors/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getNodeError(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        res.status(404).json({ message: "Error not found" });
        return;
      }
      const updated = await storage.updateNodeError(req.params.id, req.body);
      if (!updated) {
        res.status(404).json({ message: "Error not found" });
        return;
      }

      // Bugs y errores son lo mismo: al confirmar el error se crea (1:1) su bug de área/proyecto.
      let bugId = updated.bugId ?? null;
      if (req.body?.confirmed === 1 && !bugId) {
        bugId = await storage.ensureNodeErrorBug(req.params.id);
      }
      // Nombre editado desde el nodo/Journal -> también en el bug.
      if (bugId && typeof req.body?.nombre === "string") {
        await storage.syncNodeErrorToBug({ ...updated, bugId });
      }
      // Estrategias/disparadores cargados desde el nodo se reflejan en el bug para poblar los
      // desplegables del formulario de registro.
      if (bugId) {
        if (Array.isArray(req.body?.estrategias)) {
          await storage.appendSourceBugListItems(bugId, "estrategias", req.body.estrategias);
        }
        if (Array.isArray(req.body?.disparadores)) {
          await storage.appendSourceBugListItems(bugId, "disparadores", req.body.disparadores);
        }
      }

      res.json(bugId && bugId !== updated.bugId ? { ...updated, bugId } : updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/node-errors/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getNodeError(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        res.status(404).json({ message: "Error not found" });
        return;
      }
      await storage.deleteNodeError(req.params.id);
      // Es el mismo error: también se va de la tab Errores.
      if (existing.bugId) await storage.deleteSourceBug(existing.bugId);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/node-errors/:id/records", requireAuth, async (req, res) => {
    try {
      const errorBefore = await storage.getNodeError(req.params.id);
      if (!errorBefore || errorBefore.userId !== req.userId) {
        res.status(404).json({ message: "Error not found" });
        return;
      }

      const delta = req.body?.delta === -10 ? -10 : req.body?.delta === 10 ? 10 : null;
      if (delta === null) {
        res.status(400).json({ message: "delta debe ser 10 o -10" });
        return;
      }

      // Sumar xp siempre va con una estrategia (elegida de las ya guardadas, o una nueva
      // recién cargada); restar xp va igual, pero con un disparador.
      const rawEstrategia = typeof req.body?.estrategia === "string" ? req.body.estrategia.trim() : "";
      const rawDisparador = typeof req.body?.disparador === "string" ? req.body.disparador.trim() : "";
      if (delta === 10 && !rawEstrategia) {
        res.status(400).json({ message: "Elegí o cargá una estrategia para sumar xp" });
        return;
      }
      if (delta === -10 && !rawDisparador) {
        res.status(400).json({ message: "Elegí o cargá un disparador para restar xp" });
        return;
      }
      const estrategia = delta === 10 ? rawEstrategia : null;
      const disparador = delta === -10 ? rawDisparador : null;

      // Bugs y errores son lo mismo, y comparten UNA barra. Si el error ya tiene bug vinculado
      // (siempre, una vez confirmado), el +10/-10 se guarda como registro (victoria/derrota) de
      // ese bug y la barra sale de recalcular el bug -- exactamente igual que cargar la victoria/
      // derrota a mano desde el bug. No se crea un node_error_record aparte (sería doble conteo).
      let bugId = errorBefore.bugId ?? null;
      if (!bugId && errorBefore.confirmed === 1) {
        bugId = await storage.ensureNodeErrorBug(req.params.id);
      }

      let record: any;
      let pointsBefore: number;
      let pointsAfter: number;

      if (bugId) {
        // Fecha = la registrada en el nodo (skill.plannedDate); en su defecto, hoy.
        let fecha = "";
        if (errorBefore.skillId) {
          const skill = await storage.getSkill(errorBefore.skillId);
          fecha = skill?.plannedDate || "";
        }
        if (!fecha) fecha = new Date().toISOString().slice(0, 10);

        pointsBefore = errorBefore.points ?? 0;
        record = await storage.createSourceBugRecord({
          bugId,
          userId: req.userId ?? null,
          fecha,
          situacion: errorBefore.comoSi || errorBefore.nombre,
          disparador: disparador ?? "",
          estrategia: estrategia ?? "",
          resultado: delta === 10 ? "victoria" : "derrota",
        } as any);

        if (estrategia) await storage.appendSourceBugListItems(bugId, "estrategias", [estrategia]);
        if (disparador) await storage.appendSourceBugListItems(bugId, "disparadores", [disparador]);

        // createSourceBugRecord ya recalculó el bug y espejó los puntos al node_error.
        const errorAfter = await storage.getNodeError(req.params.id);
        pointsAfter = errorAfter?.points ?? pointsBefore;
      } else {
        const res2 = await storage.createNodeErrorRecord(req.params.id, delta, req.userId, estrategia, disparador);
        record = res2.record;
        pointsBefore = res2.pointsBefore;
        pointsAfter = res2.pointsAfter;
      }

      // "Vencido": la barra llega a 50 cruzando desde abajo. Si ya estaba en 50 y se vuelve a
      // tocar 50 (p.ej. -10 y +10 seguidos) no se repite el pop-up.
      const vencido = pointsBefore < 50 && pointsAfter >= 50;

      let newStrategy: string | null = null;
      if (delta === 10) {
        try {
          newStrategy = await addVictoryStrategyToJournal(req.userId!, estrategia, errorBefore.skillId ?? null);
        } catch (strategyError) {
          console.error("[POST /api/node-errors/:id/records] Journal strategy error:", strategyError);
        }
      }

      res.status(201).json({
        newStrategy,
        ...record,
        errorProgress: {
          errorName: errorBefore.nombre,
          pointsBefore,
          pointsAfter,
          estrategia,
          disparador,
        },
        vencido,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Skills Progress
  app.get("/api/skills-progress", requireAuth, async (req, res) => {
    try {
      const progress = await storage.getUserSkillsProgress(req.userId!);
      res.json(progress);
    } catch (error: any) {
      // If table doesn't exist, return empty array
      if (error.message?.includes('relation "user_skills_progress" does not exist') || 
          error.message?.includes('does not exist')) {
        console.warn('user_skills_progress table does not exist yet, returning empty array');
        res.json([]);
      } else {
        res.status(500).json({ message: error.message });
      }
    }
  });

  app.post("/api/skills-progress", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertUserSkillsProgressSchema.parse(data);
      const progress = await storage.upsertUserSkillsProgress(validated, req.userId!);
      res.json(progress);
    } catch (error: any) {
      // If table doesn't exist, we still try to provide useful feedback
      if (error.message?.includes('relation "user_skills_progress" does not exist') || 
          error.message?.includes('does not exist')) {
        console.error('user_skills_progress table does not exist. The server will attempt to create it on restart.');
        res.status(500).json({ message: 'Database table is being initialized. Please try again in a moment.' });
      } else {
        res.status(500).json({ message: error.message });
      }
    }
  });

  // Get skills progress filtered by area
  app.get("/api/skills-progress/by-area/:areaId", requireAuth, async (req, res) => {
    try {
      const { areaId } = req.params;
      const progress = await storage.getUserSkillsProgress(req.userId!);
      const filtered = progress.filter((skill) => skill.areaId === areaId);
      res.json(filtered);
    } catch (error: any) {
      if (error.message?.includes('relation "user_skills_progress" does not exist') || 
          error.message?.includes('does not exist')) {
        console.warn('user_skills_progress table does not exist yet, returning empty array');
        res.json([]);
      } else {
        res.status(500).json({ message: error.message });
      }
    }
  });

  // Global Skills (for XP tracking with areas/projects/subskills)
  // Specific routes MUST come before generic routes
  app.get("/api/global-skills/area/:areaId", requireAuth, async (req, res) => {
    try {
      const skills = await storage.getGlobalSkillsByArea(req.userId!, req.params.areaId);
      res.json(skills);
    } catch (error: any) {
      if (error.message?.includes('does not exist')) {
        res.json([]);
      } else {
        res.status(500).json({ message: error.message });
      }
    }
  });

  app.get("/api/global-skills/project/:projectId", requireAuth, async (req, res) => {
    try {
      const skills = await storage.getGlobalSkillsByProject(req.userId!, req.params.projectId);
      res.json(skills);
    } catch (error: any) {
      if (error.message?.includes('does not exist')) {
        res.json([]);
      } else {
        res.status(500).json({ message: error.message });
      }
    }
  });

  // Generic routes come after specific routes
  app.get("/api/global-skills", requireAuth, async (req, res) => {
    try {
      // Prevent HTTP caching to ensure fresh data
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      
      const skills = await storage.getGlobalSkills(req.userId!);
      res.json(skills);
    } catch (error: any) {
      if (error.message?.includes('does not exist')) {
        res.json([]);
      } else {
        res.status(500).json({ message: error.message });
      }
    }
  });

  app.get("/api/global-skills/:id", requireAuth, async (req, res) => {
    try {
      const skill = await storage.getGlobalSkill(req.params.id);
      if (!skill) {
        return res.status(404).json({ message: "Global skill not found" });
      }
      res.json(skill);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/global-skills", requireAuth, async (req, res) => {
    try {
      console.log('[global-skills POST] req.body:', req.body, 'userId:', req.userId);
      const data = { ...req.body, userId: req.userId };
      console.log('[global-skills POST] data before validation:', data);
      const validated = insertGlobalSkillSchema.parse(data);
      console.log('[global-skills POST] validated:', validated);
      const skill = await storage.createGlobalSkill(validated);
      console.log('[global-skills POST] created skill:', skill);
      res.status(201).json(skill);
    } catch (error: any) {
      console.error('[global-skills POST] ERROR:', error);
      if (error.name === "ZodError") {
        return res.status(400).json({ message: fromError(error).toString() });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/global-skills/:id", requireAuth, async (req, res) => {
    try {
      // When a skill moves to another parent, its accumulated XP moves with it:
      // the old parent loses it and the new parent gains it
      if ("parentSkillId" in req.body) {
        const existing = await storage.getGlobalSkill(req.params.id);
        const newParentId = req.body.parentSkillId || null;
        if (existing && (existing.parentSkillId || null) !== newParentId && existing.currentXp > 0) {
          if (existing.parentSkillId) {
            await storage.addXpToGlobalSkill(existing.parentSkillId, -existing.currentXp);
          }
          if (newParentId) {
            await storage.addXpToGlobalSkill(newParentId, existing.currentXp);
          }
        }
      }
      const skill = await storage.updateGlobalSkill(req.params.id, req.body);
      if (!skill) {
        return res.status(404).json({ message: "Global skill not found" });
      }
      res.json(skill);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/global-skills/:id/add-xp", requireAuth, async (req, res) => {
    try {
      const { xpAmount } = req.body;
      if (typeof xpAmount !== 'number' || xpAmount <= 0) {
        return res.status(400).json({ message: "xpAmount must be a positive number" });
      }
      const skill = await storage.addXpToGlobalSkill(req.params.id, xpAmount);
      if (!skill) {
        return res.status(404).json({ message: "Global skill not found" });
      }
      res.json(skill);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/global-skills/:id", requireAuth, async (req, res) => {
    try {
      const existingSkill = await storage.getGlobalSkill(req.params.id);
      if (!existingSkill) {
        res.status(404).json({ message: "Global skill not found" });
        return;
      }

      // Verify ownership - only the user who created the skill can delete it
      if (existingSkill.userId !== req.userId) {
        res.status(403).json({ message: "No tienes permiso para eliminar este global skill" });
        return;
      }

      await storage.deleteGlobalSkill(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/global-skills/:id/goal-xp", requireAuth, async (req, res) => {
    try {
      const { goalXp } = req.body;
      if (typeof goalXp !== 'number' || goalXp < 0) {
        return res.status(400).json({ message: "goalXp must be a non-negative number" });
      }
      
      const skill = await storage.setGoalXpGlobalSkill(req.params.id, goalXp);
      if (!skill) {
        return res.status(404).json({ message: "Global skill not found" });
      }
      
      res.json(skill);
    } catch (error: any) {
      console.error('[goal-xp PATCH] ERROR:', error);
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/global-skills/:id/complete", requireAuth, async (req, res) => {
    try {
      const skill = await storage.completeGlobalSkill(req.params.id);
      if (!skill) {
        return res.status(404).json({ message: "Global skill not found" });
      }
      res.json(skill);
    } catch (error: any) {
      console.error('[complete PATCH] ERROR:', error);
      if (error.code === "PENDING_SUBSKILLS") {
        return res.status(400).json({ 
          error: error.message,
          pendingSubskills: error.pendingSubskills 
        });
      }
      if (error.message.includes("subskills")) {
        return res.status(400).json({ message: error.message });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/global-skills/:id/uncomplete", requireAuth, async (req, res) => {
    try {
      const skill = await storage.uncompleteGlobalSkill(req.params.id);
      if (!skill) {
        return res.status(404).json({ message: "Global skill not found" });
      }
      res.json(skill);
    } catch (error: any) {
      console.error('[uncomplete PATCH] ERROR:', error);
      res.status(500).json({ message: error.message });
    }
  });

  // Cleanup endpoint: remove duplicate skills without areaId or projectId
  app.post("/api/cleanup-duplicates", requireAuth, async (req, res) => {
    try {
      const allSkills = await storage.getGlobalSkills(req.userId!);
      
      // Find all skills without areaId and projectId
      const duplicates = allSkills.filter(skill => !skill.areaId && !skill.projectId);
      
      let deleted = 0;
      for (const skill of duplicates) {
        await storage.deleteGlobalSkill(skill.id);
        deleted++;
      }
      
      res.json({ 
        success: true, 
        message: `Eliminados ${deleted} skill(s) sin área/quest`,
        deletedCount: deleted 
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Rewiring Tracker routes
  app.get("/api/rewiring-trackers", requireAuth, async (req, res) => {
    try {
      const trackers = await storage.getRewiringTrackers(req.userId!);
      const withHistory = await Promise.all(trackers.map(async (tracker) => {
        const records = await storage.getRewiringTrackerRecords(tracker.id);
        return {
          ...tracker,
          history: records.map((record) => ({ timestamp: record.timestamp, date: record.date })),
        };
      }));
      res.json(withHistory);
    } catch (error: any) {
      console.error("[GET /api/rewiring-trackers] ERROR:", error);
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.post("/api/rewiring-trackers", requireAuth, async (req, res) => {
    try {
      const validated = insertRewiringTrackerSchema.parse({
        ...req.body,
        userId: req.userId,
      });
      const tracker = await storage.createRewiringTracker({
        ...validated,
        userId: req.userId!,
        id: req.body.id,
        history: req.body.history,
      } as any);
      const records = await storage.getRewiringTrackerRecords(tracker.id);
      res.status(201).json({ ...tracker, history: records.map((record) => ({ timestamp: record.timestamp, date: record.date })) });
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: fromError(error).toString() });
      }
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.put("/api/rewiring-trackers/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getRewiringTracker(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Tracker not found" });
      }

      const updateSkillIds: string[] = Array.isArray(req.body.skillIds)
        ? req.body.skillIds
        : req.body.skillId ? [req.body.skillId] : [];

      const updateData = {
        name: req.body.name,
        areaId: req.body.areaId ?? null,
        projectId: req.body.projectId ?? null,
        skillId: updateSkillIds[0] ?? null,
        skillIds: updateSkillIds,
        bodyLinks: Array.isArray(req.body.bodyLinks) ? req.body.bodyLinks : [],
        habitId: req.body.habitId ?? null,
        ...(req.body.targetLevel !== undefined ? { targetLevel: req.body.targetLevel } : {}),
        ...(req.body.timesPerDay !== undefined ? { timesPerDay: req.body.timesPerDay } : {}),
        ...(req.body.minutesPerRep !== undefined ? { minutesPerRep: req.body.minutesPerRep } : {}),
      };

      const updated = await storage.updateRewiringTracker(req.params.id, updateData as any);
      if (!updated) {
        return res.status(404).json({ message: "Tracker not found" });
      }

      const records = await storage.getRewiringTrackerRecords(updated.id);
      res.json({ ...updated, history: records.map((record) => ({ timestamp: record.timestamp, date: record.date })) });
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.delete("/api/rewiring-trackers/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getRewiringTracker(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Tracker not found" });
      }

      await storage.deleteRewiringTracker(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.post("/api/rewiring-trackers/:id/record", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getRewiringTracker(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Tracker not found" });
      }

      const { date } = req.body;
      if (!date) {
        return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });
      }

      const { tracker } = await storage.recordRewiringTrackerAction(req.params.id, req.userId!, date);
      const records = await storage.getRewiringTrackerRecords(tracker.id);
      res.json({ ...tracker, history: records.map((record) => ({ timestamp: record.timestamp, date: record.date })) });
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.post("/api/rewiring-trackers/:id/archive", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getRewiringTracker(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Tracker not found" });
      }

      const archived = await storage.archiveRewiringTracker(req.params.id);
      if (!archived) {
        return res.status(404).json({ message: "Tracker not found" });
      }

      const records = await storage.getRewiringTrackerRecords(archived.id);
      res.json({ ...archived, history: records.map((record) => ({ timestamp: record.timestamp, date: record.date })) });
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  // Body progress (Fuerza/Flexibilidad) routes
  app.get("/api/body-progress", requireAuth, async (req, res) => {
    try {
      const rows = await storage.getBodyProgress(req.userId!);
      res.json(rows);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.put("/api/body-progress", requireAuth, async (req, res) => {
    try {
      const { zone, dimension, lvl, val } = req.body;
      const validZones = ["brazos", "abdomen", "piernas", "mente"];
      const validDimensions = ["fuerza", "flex"];
      if (!validZones.includes(zone) || !validDimensions.includes(dimension)) {
        return res.status(400).json({ message: "zone/dimension inválidos" });
      }
      if (typeof lvl !== "number" || typeof val !== "number") {
        return res.status(400).json({ message: "lvl/val deben ser numéricos" });
      }

      const row = await storage.upsertBodyProgress({
        id: `${req.userId}:${zone}:${dimension}`,
        userId: req.userId!,
        zone,
        dimension,
        lvl,
        val,
      });
      res.json(row);
    } catch (error: any) {
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  // Habits routes
  app.get("/api/habits", requireAuth, async (req, res) => {
    try {
      console.log("[GET /api/habits] Starting request for userId:", req.userId);
      const habits = await storage.getHabits(req.userId!);
      console.log("[GET /api/habits] Retrieved", habits.length, "habits from storage");
      console.log("[GET /api/habits] Habits data:", JSON.stringify(habits.slice(0, 2), null, 2));
      
      // Parse freezeDates from JSON string to array
      const habitsWithParsedFreezes = habits.map((habit: any) => ({
        ...habit,
        freezeDates: JSON.parse(habit.freezeDates || "[]"),
      }));
      
      res.json(habitsWithParsedFreezes);
    } catch (error: any) {
      console.error("[GET /api/habits] ERROR:", error);
      console.error("[GET /api/habits] Error message:", error.message);
      console.error("[GET /api/habits] Error stack:", error.stack);
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.post("/api/habits", requireAuth, async (req, res) => {
    try {
      console.log("📝 Creating habit. Body:", req.body, "UserId:", req.userId);
      const data = { ...req.body, userId: req.userId };
      console.log("📝 Data to validate:", data);
      const validated = insertHabitSchema.parse(data);
      console.log("✅ Validated data:", validated);
      const habit = await storage.createHabit(validated);
      console.log("✅ Habit created:", habit);
      res.status(201).json(habit);
    } catch (error: any) {
      console.error("❌ Habit creation error:", error);
      if (error.name === "ZodError") {
        console.error("❌ Validation error:", error.errors);
        return res.status(400).json({ message: fromError(error).toString() });
      }
      res.status(500).json({ message: error.message || "Internal server error" });
    }
  });

  app.patch("/api/habits/:id", requireAuth, async (req, res) => {
    try {
      // Verify ownership
      const habit = await storage.getHabit(req.params.id);
      if (!habit || habit.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para editar este hábito" });
      }

      // Serialize freezeDates if provided
      const updateData = { ...req.body };
      if (updateData.freezeDates !== undefined) {
        updateData.freezeDates = JSON.stringify(updateData.freezeDates);
      }

      const updated = await storage.updateHabit(req.params.id, updateData);
      if (!updated) {
        return res.status(404).json({ message: "Hábito no encontrado" });
      }
      
      // Parse freezeDates before sending response
      const response = {
        ...updated,
        freezeDates: JSON.parse((updated as any).freezeDates || "[]"),
      };
      
      res.json(response);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/habits/:id", requireAuth, async (req, res) => {
    try {
      // Verify ownership
      const habit = await storage.getHabit(req.params.id);
      if (!habit || habit.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar este hábito" });
      }

      await storage.deleteHabit(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Award XP to linked skill when habit is completed
  app.post("/api/habits/:habitId/award-xp", requireAuth, async (req, res) => {
    try {
      // Verify habit ownership
      const habit = await storage.getHabit(req.params.habitId);
      if (!habit || habit.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para este hábito" });
      }

      const habitSkillIds = Array.isArray(habit.skillIds) && habit.skillIds.length > 0
        ? habit.skillIds
        : habit.skillId ? [habit.skillId] : [];

      // If no linked skill, just return success
      if (habitSkillIds.length === 0) {
        return res.json({ xpAwarded: 0, message: "Hábito sin skill linkeado", xpAwards: [] });
      }

      const xpToAward = 5;
      const xpAwards = [];

      for (const skillId of habitSkillIds) {
        const skill = await storage.getGlobalSkill(skillId);
        if (!skill) continue;

        const updatedSkill = await storage.addXpToGlobalSkill(skillId, xpToAward);
        if (!updatedSkill) continue;

        xpAwards.push({
          xpAwarded: xpToAward,
          skillId,
          skillName: skill.name,
          newXp: updatedSkill.currentXp,
          newLevel: updatedSkill.level,
        });
      }

      if (xpAwards.length === 0) {
        return res.status(404).json({ message: "Skill linkeado al hábito no encontrado" });
      }

      return res.json({
        xpAwarded: xpAwards[0].xpAwarded,
        skillId: xpAwards[0].skillId,
        skillName: xpAwards[0].skillName,
        newXp: xpAwards[0].newXp,
        newLevel: xpAwards[0].newLevel,
        xpAwards,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Habit Records routes
  app.get("/api/habit-records/:habitId", requireAuth, async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      if (!startDate || !endDate) {
        return res.status(400).json({ message: "startDate y endDate son requeridos" });
      }

      // Verify habit ownership
      const habit = await storage.getHabit(req.params.habitId);
      if (!habit || habit.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para acceder a estos registros" });
      }

      const records = await storage.getHabitRecords(
        req.params.habitId,
        startDate as string,
        endDate as string
      );
      res.json(records);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/habit-records/:habitId", requireAuth, async (req, res) => {
    try {
      const { date, completed } = req.body;
      if (!date) {
        return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });
      }
      if (typeof completed !== "number" || (completed !== 0 && completed !== 1)) {
        return res.status(400).json({ message: "completed debe ser 0 o 1" });
      }

      // Verify habit ownership
      const habit = await storage.getHabit(req.params.habitId);
      if (!habit || habit.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para registrar en este hábito" });
      }

      const record = await storage.upsertHabitRecord(
        req.params.habitId,
        req.userId!,
        date,
        completed as 0 | 1
      );
      res.status(201).json(record);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Today Task Slots (franja horaria de tareas de "Hoy": mañana/mediodía/tarde/noche)
  app.get("/api/today-task-slots", requireAuth, async (req, res) => {
    try {
      const { date } = req.query;
      if (!date) {
        return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });
      }
      const slots = await storage.getTodayTaskSlots(req.userId!, date as string);
      res.json(slots);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/today-task-slots", requireAuth, async (req, res) => {
    try {
      const { date, taskType, taskId, slot, position, keepExisting, tzOffsetMinutes } = req.body;
      if (!date || !taskType || !taskId || !slot) {
        return res.status(400).json({ message: "date, taskType, taskId y slot son requeridos" });
      }
      if (!["habit", "node", "practice", "manual", "rewiring"].includes(taskType)) {
        return res.status(400).json({ message: "taskType debe ser habit, node, practice, manual o rewiring" });
      }
      // "added" = hábito no programado ese día agregado a mano a tareas de hoy, sin franja.
      if (!["morning", "midday", "afternoon", "night", "hidden", "added"].includes(slot)) {
        return res.status(400).json({ message: "slot debe ser morning, midday, afternoon, night, hidden o added" });
      }

      // keepExisting: solo asigna franja si la tarea todavía no tiene una ese día (p.ej. al
      // confirmar un nodo que ya estaba ubicado en una franja, no se lo mueve de lugar).
      if (keepExisting) {
        const current = (await storage.getTodayTaskSlots(req.userId!, date)).find(
          (s) => s.taskType === taskType && s.taskId === taskId
        );
        if (current) return res.status(200).json(current);
      }

      // "beforePending": la tarea entra justo antes de la primera pendiente de la franja (ver
      // insertTodayTaskSlotBeforePending) — para los nodos sin fecha recién confirmados.
      if (position === "beforePending") {
        const slots = await storage.insertTodayTaskSlotBeforePending(
          { userId: req.userId!, date, taskType, taskId, slot },
          Number(tzOffsetMinutes) || 0
        );
        const inserted = slots.find((s) => s.taskType === taskType && s.taskId === taskId);
        return res.status(201).json(inserted);
      }

      const result = await storage.upsertTodayTaskSlot({
        userId: req.userId!,
        date,
        taskType,
        taskId,
        slot,
      }, position === "start" ? "start" : "end");
      res.status(201).json(result);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/today-task-slots", requireAuth, async (req, res) => {
    try {
      const { date, taskType, taskId } = req.query;
      if (!date || !taskType || !taskId) {
        return res.status(400).json({ message: "date, taskType y taskId son requeridos" });
      }
      await storage.deleteTodayTaskSlot(req.userId!, date as string, taskType as string, taskId as string);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/today-task-slots/reorder", requireAuth, async (req, res) => {
    try {
      const { date, slot, order } = req.body;
      if (!date || !slot || !Array.isArray(order)) {
        return res.status(400).json({ message: "date, slot y order (lista de tareas) son requeridos" });
      }
      if (!["morning", "midday", "afternoon", "night", "hidden"].includes(slot)) {
        return res.status(400).json({ message: "slot debe ser morning, midday, afternoon, night o hidden" });
      }
      for (const item of order) {
        if (!item || !["habit", "node", "practice", "manual", "rewiring"].includes(item.taskType) || !item.taskId) {
          return res.status(400).json({ message: "cada elemento de order necesita taskType y taskId válidos" });
        }
      }
      await storage.reorderTodayTaskSlotBucket(req.userId!, date, slot, order);
      const slots = await storage.getTodayTaskSlots(req.userId!, date);
      res.json(slots);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Sub-pasos (checklist del día) de las tareas de "Tareas de hoy" que no son nodos.
  app.get("/api/today-task-substeps", requireAuth, async (req, res) => {
    try {
      const { date } = req.query;
      if (!date || typeof date !== "string") {
        return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });
      }
      res.json(await storage.getTodayTaskSubsteps(req.userId!, date));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/today-task-substeps", requireAuth, async (req, res) => {
    try {
      const { date, taskType, taskId, title } = req.body;
      if (!date || !taskType || !taskId || !title || typeof title !== "string" || !title.trim()) {
        return res.status(400).json({ message: "date, taskType, taskId y title son requeridos" });
      }
      // Los nodos tienen su propio sub-árbol: no llevan sub-pasos.
      if (!["habit", "practice", "manual", "rewiring"].includes(taskType)) {
        return res.status(400).json({ message: "taskType debe ser habit, practice, manual o rewiring" });
      }
      const substep = await storage.createTodayTaskSubstep({
        userId: req.userId!,
        date,
        taskType,
        taskId: String(taskId),
        title: title.trim(),
      });
      res.status(201).json(substep);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Sub-paso permanente de un hábito: se guarda la plantilla y, si viene `date`, se crea ya su copia
  // de ese día (el resto de los días la crea /sync al abrir "Tareas de hoy").
  app.post("/api/habit-substeps", requireAuth, async (req, res) => {
    try {
      const { habitId, title, minutes, date } = req.body;
      if (!habitId || !title || typeof title !== "string" || !title.trim()) {
        return res.status(400).json({ message: "habitId y title son requeridos" });
      }
      if (minutes !== undefined && minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) {
        return res.status(400).json({ message: "minutes debe ser un entero >= 0 o null" });
      }
      const habit = await storage.getHabit(String(habitId));
      if (!habit || habit.userId !== req.userId) {
        return res.status(404).json({ message: "Hábito no encontrado" });
      }
      const template = await storage.createHabitSubstep({ userId: req.userId!, habitId: habit.id, title: title.trim(), minutes: minutes ?? null });
      if (date) await storage.syncHabitSubstepsForDate(req.userId!, String(date), [habit.id]);
      res.status(201).json(template);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/today-task-substeps/sync", requireAuth, async (req, res) => {
    try {
      const { date, habitIds } = req.body;
      if (!date || !Array.isArray(habitIds)) {
        return res.status(400).json({ message: "date y habitIds son requeridos" });
      }
      const created = await storage.syncHabitSubstepsForDate(req.userId!, String(date), habitIds.map(String));
      res.json({ created });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/today-task-substeps/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getTodayTaskSubstep(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Sub-paso no encontrado" });
      }
      const { title, done, sortOrder, minutes, minutesManual, deadline, startTime, slot } = req.body;
      if (deadline !== undefined && deadline !== null && (typeof deadline !== "string" || !/^\d{2}:\d{2}$/.test(deadline))) {
        return res.status(400).json({ message: "deadline debe tener formato HH:MM o null" });
      }
      if (slot !== undefined && slot !== null && !["morning", "midday", "afternoon", "night"].includes(slot)) {
        return res.status(400).json({ message: "slot debe ser morning, midday, afternoon, night o null" });
      }
      if (startTime !== undefined && startTime !== null && (typeof startTime !== "string" || !/^\d{2}:\d{2}$/.test(startTime))) {
        return res.status(400).json({ message: "startTime debe tener formato HH:MM o null" });
      }
      if (minutes !== undefined && minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) {
        return res.status(400).json({ message: "minutes debe ser un entero >= 0 o null" });
      }
      if (done !== undefined && done !== 0 && done !== 1) {
        return res.status(400).json({ message: "done debe ser 0 o 1" });
      }
      if (sortOrder !== undefined && !Number.isInteger(sortOrder)) {
        return res.status(400).json({ message: "sortOrder debe ser un entero" });
      }
      const updated = await storage.updateTodayTaskSubstep(req.params.id, {
        ...(title !== undefined ? { title: String(title).trim() } : {}),
        ...(done !== undefined ? { done } : {}),
        ...(sortOrder !== undefined ? { sortOrder } : {}),
        ...(minutes !== undefined ? { minutes } : {}),
        ...(minutesManual === 0 || minutesManual === 1 ? { minutesManual } : {}),
        ...(deadline !== undefined ? { deadline } : {}),
        ...(startTime !== undefined ? { startTime } : {}),
        ...(slot !== undefined ? { slot } : {}),
      });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/today-task-substeps/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getTodayTaskSubstep(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Sub-paso no encontrado" });
      }
      await storage.deleteTodayTaskSubstep(req.params.id, req.query.scope === "day");
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Today Priorities (hasta 3 tareas "no negociables" del día, la estrellita de "Tareas de hoy")
  app.get("/api/today-priorities", requireAuth, async (req, res) => {
    try {
      const { date } = req.query;
      if (!date) {
        return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });
      }
      const taskKeys = await storage.getTodayPriorities(req.userId!, date as string);
      res.json({ date, taskKeys });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/today-priorities", requireAuth, async (req, res) => {
    try {
      const { date, taskKeys } = req.body;
      if (!date || !Array.isArray(taskKeys) || taskKeys.some((k: unknown) => typeof k !== "string" || !k)) {
        return res.status(400).json({ message: "date y taskKeys (lista de strings) son requeridos" });
      }
      const unique = Array.from(new Set(taskKeys as string[]));
      if (unique.length > 3) {
        return res.status(400).json({ message: "Podés elegir como máximo 3 prioridades por día" });
      }
      const saved = await storage.setTodayPriorities(req.userId!, date, unique);
      res.json({ date, taskKeys: saved });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // "¿En qué estoy trabajando para mejorar hoy?" (debajo de la barra de "Tareas de hoy").
  // ?date=YYYY-MM-DD → la de ese día (y la anterior más reciente, para precargar al responder);
  // ?startDate=&endDate= → las de un rango (calendario).
  const isDateStr = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  app.get("/api/improvement-focus", requireAuth, async (req, res) => {
    try {
      const { date, startDate, endDate } = req.query;
      if (isDateStr(startDate) && isDateStr(endDate)) {
        return res.json(await storage.getImprovementFocusRange(req.userId!, startDate, endDate));
      }
      if (!isDateStr(date)) {
        return res.status(400).json({ message: "date (YYYY-MM-DD) o startDate/endDate son requeridos" });
      }
      const [today] = await storage.getImprovementFocusRange(req.userId!, date, date);
      const previous = await storage.getPreviousImprovementFocus(req.userId!, date);
      res.json({ date, text: today?.text ?? "", mistakeText: today?.mistakeText ?? "", previous });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/improvement-focus", requireAuth, async (req, res) => {
    try {
      // text = "¿En qué estoy trabajando para mejorar hoy?", mistakeText = "¿En qué voy a
      // equivocarme hoy?". Se guarda solo lo que venga.
      const { date, text, mistakeText } = req.body;
      const hasText = typeof text === "string";
      const hasMistake = typeof mistakeText === "string";
      if (!isDateStr(date) || (!hasText && !hasMistake)) {
        return res.status(400).json({ message: "date (YYYY-MM-DD) y text o mistakeText son requeridos" });
      }
      const saved = await storage.setImprovementFocus(req.userId!, date, {
        ...(hasText ? { text: text.trim().slice(0, 2000) } : {}),
        ...(hasMistake ? { mistakeText: mistakeText.trim().slice(0, 2000) } : {}),
      });
      res.json({ date, ...saved });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Task Timers (contador de arranque de las tareas de "Tareas de hoy", ver task-timers.ts)
  app.get("/api/task-timers", requireAuth, async (req, res) => {
    try {
      const { date } = req.query;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });
      }
      res.json(await storage.getTaskTimers(req.userId!, date));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/task-timers", requireAuth, async (req, res) => {
    try {
      const { date, taskKey, status, since, elapsedMs, starterMs } = req.body;
      const isMs = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof taskKey !== "string" || !taskKey) {
        return res.status(400).json({ message: "date (YYYY-MM-DD) y taskKey son requeridos" });
      }
      if ((status !== "running" && status !== "paused") || !isMs(elapsedMs) || !isMs(starterMs) || (status === "running" && !isMs(since))) {
        return res.status(400).json({ message: "status, elapsedMs y starterMs (y since si está corriendo) son requeridos" });
      }
      const saved = await storage.upsertTaskTimer(req.userId!, {
        date,
        taskKey,
        status,
        since: status === "running" ? Math.round(since) : null,
        elapsedMs: Math.round(elapsedMs),
        starterMs: Math.round(starterMs),
      });
      res.json(saved);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/task-timers", requireAuth, async (req, res) => {
    try {
      const { date, taskKey } = req.query;
      if (typeof date !== "string" || typeof taskKey !== "string" || !date || !taskKey) {
        return res.status(400).json({ message: "date y taskKey son requeridos" });
      }
      await storage.deleteTaskTimer(req.userId!, date, taskKey);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Manual Today Tasks (tareas agregadas a mano en "Tareas de hoy", con mantener presionado el fondo)
  app.get("/api/manual-today-tasks", requireAuth, async (req, res) => {
    try {
      const { date, endDate, seedDefaults } = req.query;
      if (!date) {
        return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });
      }
      // El front pide sembrar las tareas por defecto (comidas) solo para hoy y días futuros
      // (lo decide con su fecha local), así los días pasados no se llenan de tareas pendientes.
      if (seedDefaults === "1") {
        await storage.seedDefaultManualTodayTasks(req.userId!, date as string);
        // Una comida registrada antes de que se sembraran las tareas (o desde otro lado) tiene
        // que verse ya confirmada en "Tareas de hoy".
        const mealDay = await storage.getMealTrackerDay(req.userId!, date as string);
        if (mealDay) await syncMealTrackerDefaultTasks(req.userId!, date as string, mealDay.meals as any, false);
      }
      const tasks = await storage.getManualTodayTasks(req.userId!, date as string, endDate as string | undefined);
      res.json(tasks);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Eventos asociados a un área/quest cuyo día ya llegó (date <= upTo) y todavía no tienen su
  // nodo creado: el front los materializa en el árbol al cargar.
  app.get("/api/manual-today-tasks/pending-node-links", requireAuth, async (req, res) => {
    try {
      const { upTo } = req.query;
      if (!upTo || typeof upTo !== "string") {
        return res.status(400).json({ message: "upTo es requerido (formato YYYY-MM-DD)" });
      }
      res.json(await storage.getPendingNodeLinkedManualTasks(req.userId!, upTo));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Actividades: tareas ya armadas (título + skills globales) para agregar a "Tareas de hoy".
  // El XP no se elige: completar una suma siempre ACTIVITY_XP (1 bloque de los 10 de la barra).
  const ACTIVITY_XP = 10;
  const parseActivityBody = (body: any, partial: boolean): { error?: string; value?: { title?: string; xp?: number; skillIds?: string[] } } => {
    const { title, skillIds } = body ?? {};
    if (!partial || title !== undefined) {
      if (typeof title !== "string" || !title.trim()) return { error: "title es requerido" };
    }
    if (skillIds !== undefined && (!Array.isArray(skillIds) || skillIds.some((id: unknown) => typeof id !== "string"))) {
      return { error: "skillIds debe ser una lista de ids" };
    }
    return {
      value: {
        ...(title !== undefined ? { title: String(title).trim().slice(0, 200) } : {}),
        xp: ACTIVITY_XP,
        ...(skillIds !== undefined ? { skillIds: skillIds as string[] } : {}),
      },
    };
  };

  app.get("/api/today-activities", requireAuth, async (req, res) => {
    try {
      res.json(await storage.getTodayActivities(req.userId!));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/today-activities", requireAuth, async (req, res) => {
    try {
      const parsed = parseActivityBody(req.body, false);
      if (parsed.error) return res.status(400).json({ message: parsed.error });
      const v = parsed.value!;
      const activity = await storage.createTodayActivity({ userId: req.userId!, title: v.title!, xp: v.xp!, skillIds: v.skillIds ?? [] });
      res.status(201).json(activity);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/today-activities/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getTodayActivity(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Actividad no encontrada" });
      }
      const parsed = parseActivityBody(req.body, true);
      if (parsed.error) return res.status(400).json({ message: parsed.error });
      res.json(await storage.updateTodayActivity(req.params.id, parsed.value!));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/today-activities/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getTodayActivity(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Actividad no encontrada" });
      }
      await storage.deleteTodayActivity(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/manual-today-tasks", requireAuth, async (req, res) => {
    try {
      const { date, title, kind, linkedKind, linkedParentId, minutes, deadline, startTime, activityId } = req.body;
      // Creada desde una actividad: lleva sus skills y el XP fijo de las actividades.
      const activity = activityId ? await storage.getTodayActivity(String(activityId)) : undefined;
      if (activityId && (!activity || activity.userId !== req.userId)) {
        return res.status(404).json({ message: "Actividad no encontrada" });
      }
      if (minutes !== undefined && minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) {
        return res.status(400).json({ message: "minutes debe ser un entero >= 0 o null" });
      }
      if (!date || !title || typeof title !== "string" || !title.trim()) {
        return res.status(400).json({ message: "date y title son requeridos" });
      }
      if (kind !== undefined && kind !== "task" && kind !== "event") {
        return res.status(400).json({ message: "kind debe ser task o event" });
      }
      if (linkedParentId && linkedKind !== "area" && linkedKind !== "project") {
        return res.status(400).json({ message: "linkedKind debe ser area o project" });
      }
      const task = await storage.createManualTodayTask({
        userId: req.userId!,
        date,
        title: title.trim(),
        kind: kind === "event" ? "event" : "task",
        done: 0,
        ...(linkedParentId ? { linkedKind, linkedParentId: String(linkedParentId) } : {}),
        ...(minutes ? { minutes } : {}),
        ...(typeof deadline === "string" && /^\d{2}:\d{2}$/.test(deadline) ? { deadline } : {}),
        ...(typeof startTime === "string" && /^\d{2}:\d{2}$/.test(startTime) ? { startTime } : {}),
        ...(activity ? { xp: ACTIVITY_XP, xpSkillIds: Array.isArray(activity.skillIds) ? activity.skillIds : [] } : {}),
      });
      res.status(201).json(task);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/manual-today-tasks/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getManualTodayTask(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Tarea no encontrada" });
      }
      const { title, done, date, minutes, linkedSkillId, deadline, startTime } = req.body;
      if (deadline !== undefined && deadline !== null && (typeof deadline !== "string" || !/^\d{2}:\d{2}$/.test(deadline))) {
        return res.status(400).json({ message: "deadline debe tener formato HH:MM o null" });
      }
      if (startTime !== undefined && startTime !== null && (typeof startTime !== "string" || !/^\d{2}:\d{2}$/.test(startTime))) {
        return res.status(400).json({ message: "startTime debe tener formato HH:MM o null" });
      }
      if (done !== undefined && done !== 0 && done !== 1) {
        return res.status(400).json({ message: "done debe ser 0 o 1" });
      }
      if (minutes !== undefined && minutes !== null && (!Number.isInteger(minutes) || minutes < 0)) {
        return res.status(400).json({ message: "minutes debe ser un entero >= 0 o null" });
      }
      if (date !== undefined && (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))) {
        return res.status(400).json({ message: "date debe tener formato YYYY-MM-DD" });
      }
      const updated = await storage.updateManualTodayTask(req.params.id, {
        ...(title !== undefined ? { title: String(title).trim() } : {}),
        ...(done !== undefined ? { done } : {}),
        ...(date !== undefined ? { date } : {}),
        ...(minutes !== undefined ? { minutes } : {}),
        ...(linkedSkillId !== undefined ? { linkedSkillId: linkedSkillId === null ? null : String(linkedSkillId) } : {}),
        ...(deadline !== undefined ? { deadline } : {}),
        ...(startTime !== undefined ? { startTime } : {}),
      });
      // Si se movió de día, la franja horaria asignada quedó atada a la fecha vieja: no tiene
      // sentido dejarla huérfana ahí (el día viejo ya no la va a mostrar, pero queda basura en
      // la tabla). Se limpia; en el día nuevo arranca "Sin asignar" como cualquier tarea movida.
      if (date !== undefined && existing.date !== date) {
        await storage.deleteTodayTaskSlot(req.userId!, existing.date, "manual", existing.id);
      }
      // Tarea agendada desde el mapa de habilidades: confirmarla desbloquea esa habilidad (o
      // marca esa actividad; desconfirmarla la vuelve a dejar pendiente).
      const radarUnlock = done !== undefined && done !== existing.done
        ? await syncRadarForTask(req.userId!, existing.id, done, !!existing.linkedSkillId)
        : null;
      // Tarea creada desde una actividad: confirmarla suma su XP a sus skills globales y
      // desconfirmarla lo resta (xpAwarded evita sumarlo dos veces).
      const xpAwards: { skillId: string; skillName: string; xpAwarded: number; newXp: number; newLevel: number }[] = [];
      let result = updated;
      const xpSkillIds = Array.isArray(existing.xpSkillIds) ? existing.xpSkillIds : [];
      if (done !== undefined && existing.xp && existing.xp > 0 && xpSkillIds.length > 0 &&
          ((done === 1 && existing.xpAwarded !== 1) || (done === 0 && existing.xpAwarded === 1))) {
        const delta = done === 1 ? existing.xp : -existing.xp;
        for (const skillId of xpSkillIds) {
          const skill = await storage.getGlobalSkill(skillId);
          if (!skill || skill.userId !== req.userId) continue;
          const after = await storage.addXpToGlobalSkill(skillId, delta);
          if (after && delta > 0) {
            xpAwards.push({ skillId, skillName: skill.name, xpAwarded: delta, newXp: after.currentXp, newLevel: after.level });
          }
        }
        result = await storage.updateManualTodayTask(req.params.id, { xpAwarded: done === 1 ? 1 : 0 });
      }
      res.json({ ...result, ...(radarUnlock ? { radarUnlock } : {}), ...(xpAwards.length > 0 ? { xpAwards } : {}) });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/manual-today-tasks/:id", requireAuth, async (req, res) => {
    try {
      const existing = await storage.getManualTodayTask(req.params.id);
      if (!existing || existing.userId !== req.userId) {
        return res.status(404).json({ message: "Tarea no encontrada" });
      }
      await storage.deleteManualTodayTask(req.params.id);
      await storage.deleteTodayTaskSlot(req.userId!, existing.date, "manual", existing.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Space-Repetition Practices
  app.get("/api/space-repetition", requireAuth, async (req, res) => {
    try {
      const practices = await storage.getSpaceRepetitionPractices(req.userId!);
      // Normalize any null values from before the migration
      const normalized = practices.map((record: any) => {
        let completedIntervalsArray: number[] = [];
        if (record.completedIntervals) {
          try {
            completedIntervalsArray = typeof record.completedIntervals === "string" 
              ? JSON.parse(record.completedIntervals)
              : record.completedIntervals;
          } catch (e) {
            completedIntervalsArray = [];
          }
        }
        
        let completedIntervalsL2Array: number[] = [];
        if (record.completedIntervalsL2) {
          try {
            completedIntervalsL2Array = typeof record.completedIntervalsL2 === "string"
              ? JSON.parse(record.completedIntervalsL2)
              : record.completedIntervalsL2;
          } catch (e) {
            completedIntervalsL2Array = [];
          }
        }
        
        let lostIntervalsArray: number[] = [];
        if (record.lostIntervals) {
          try {
            lostIntervalsArray = typeof record.lostIntervals === "string" 
              ? JSON.parse(record.lostIntervals)
              : record.lostIntervals;
          } catch (e) {
            lostIntervalsArray = [];
          }
        }
        return {
          ...record,
          level: record.level ?? 1,
          level1CompletedDate: record.level1CompletedDate ?? null,
          completedIntervals: completedIntervalsArray,
          completedIntervalsL2: completedIntervalsL2Array,
          lostIntervals: lostIntervalsArray,
        };
      });
      res.json(normalized);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/space-repetition", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const validated = insertSpaceRepetitionPracticeSchema.parse(data);
      const practice = await storage.createSpaceRepetitionPractice(validated as InsertSpaceRepetitionPractice & { userId: string });
      res.status(201).json(practice);
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: fromError(error).toString() });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/space-repetition/:id", requireAuth, async (req, res) => {
    try {
      // Verify ownership
      const practice = await storage.getSpaceRepetitionPractice(req.params.id);
      if (!practice || practice.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para editar esta práctica" });
      }

      const updated = await storage.updateSpaceRepetitionPractice(req.params.id, req.body);
      if (!updated) {
        return res.status(404).json({ message: "Práctica no encontrada" });
      }

      // Un intervalo nuevo confirmado (en cualquier nivel) se registra como nodo SideQuest en el
      // área/quest unido. Se detecta acá porque se confirma desde varios lugares del cliente.
      const intervalCount = (v: unknown): number => {
        if (Array.isArray(v)) return v.length;
        if (typeof v === "string") { try { const p = JSON.parse(v); return Array.isArray(p) ? p.length : 0; } catch { return 0; } }
        return 0;
      };
      const confirmedInterval =
        (req.body.completedIntervals !== undefined && intervalCount(req.body.completedIntervals) > intervalCount(practice.completedIntervals)) ||
        (req.body.completedIntervalsL2 !== undefined && intervalCount(req.body.completedIntervalsL2) > intervalCount(practice.completedIntervalsL2)) ||
        // "Repetición por contexto": no tiene intervalos, cada vez que sucedió la situación suma un registro.
        (updated.repetitionType === "context" && req.body.conceptAnswers !== undefined && intervalCount(req.body.conceptAnswers) > intervalCount(practice.conceptAnswers));
      if (confirmedInterval && (updated.sideQuestAreaId || updated.sideQuestProjectId)) {
        try {
          await createLoggedSideQuestNode(
            { areaId: updated.sideQuestAreaId, projectId: updated.sideQuestProjectId },
            req.userId!,
            `Repasé ${updated.name}`,
          );
        } catch (error) {
          console.error("Error creating space repetition side quest node:", error);
        }
      }

      // Normalize all array fields in response
      let completedIntervalsArray: number[] = [];
      if (updated.completedIntervals) {
        try {
          completedIntervalsArray = typeof updated.completedIntervals === "string"
            ? JSON.parse(updated.completedIntervals)
            : updated.completedIntervals;
        } catch (e) {
          completedIntervalsArray = [];
        }
      }
      
      let completedIntervalsL2Array: number[] = [];
      if (updated.completedIntervalsL2) {
        try {
          completedIntervalsL2Array = typeof updated.completedIntervalsL2 === "string"
            ? JSON.parse(updated.completedIntervalsL2)
            : updated.completedIntervalsL2;
        } catch (e) {
          completedIntervalsL2Array = [];
        }
      }
      
      let lostIntervalsArray: number[] = [];
      if (updated.lostIntervals) {
        try {
          lostIntervalsArray = typeof updated.lostIntervals === "string"
            ? JSON.parse(updated.lostIntervals)
            : updated.lostIntervals;
        } catch (e) {
          lostIntervalsArray = [];
        }
      }
      
      res.json({
        ...updated,
        completedIntervals: completedIntervalsArray,
        completedIntervalsL2: completedIntervalsL2Array,
        lostIntervals: lostIntervalsArray,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/space-repetition/:id", requireAuth, async (req, res) => {
    try {
      // Verify ownership
      const practice = await storage.getSpaceRepetitionPractice(req.params.id);
      if (!practice || practice.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar esta práctica" });
      }

      await storage.deleteSpaceRepetitionPractice(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ MEAL TRACKER (Mi Día) ============
  const MEAL_TRACKER_MEAL_IDS = ["desayuno", "almuerzo", "merienda", "cena"];

  function mealTrackerCatOn(meals: Record<string, Record<string, Record<string, boolean>>>, mealId: string, catKey: string): boolean {
    const cat = meals?.[mealId]?.[catKey];
    return cat ? Object.values(cat).some(Boolean) : false;
  }

  function mealTrackerCoreComplete(meals: Record<string, Record<string, Record<string, boolean>>>): boolean {
    const proteina = MEAL_TRACKER_MEAL_IDS.some((m) => mealTrackerCatOn(meals, m, "proteina"));
    const vegetales = mealTrackerCatOn(meals, "almuerzo", "vegetales") || mealTrackerCatOn(meals, "cena", "vegetales");
    const carbos = MEAL_TRACKER_MEAL_IDS.some((m) => mealTrackerCatOn(meals, m, "carbos"));
    const fruta = MEAL_TRACKER_MEAL_IDS.some((m) => mealTrackerCatOn(meals, m, "fruta"));
    return proteina && vegetales && carbos && fruta;
  }

  // Comida → sufijo de su tarea por defecto en "Tareas de hoy" (ver seedDefaultManualTodayTasks).
  const MEAL_TRACKER_DEFAULT_TASK_KEYS: Record<string, string> = {
    desayuno: "breakfast",
    almuerzo: "lunch",
    merienda: "snack",
    cena: "dinner",
  };

  // Registrar una comida (tener algo tildado en cualquiera de sus categorías) confirma su tarea
  // por defecto del día ("Desayuná", "Almorzá"…). Con allowUnset, una comida sin nada tildado
  // también la vuelve a pendiente — se usa al editar las comidas, no al solo listar las tareas,
  // para no destildar tareas confirmadas antes de que existiera este vínculo. Si la tarea no
  // existe (día pasado sin sembrar), no hace nada.
  async function syncMealTrackerDefaultTasks(
    userId: string,
    date: string,
    meals: Record<string, Record<string, Record<string, boolean>>> | null | undefined,
    allowUnset: boolean,
  ): Promise<void> {
    for (const mealId of MEAL_TRACKER_MEAL_IDS) {
      const registered = Object.keys(meals?.[mealId] || {}).some((catKey) => mealTrackerCatOn(meals as any, mealId, catKey));
      if (!registered && !allowUnset) continue;
      const taskId = `${userId}:${date}:default:${MEAL_TRACKER_DEFAULT_TASK_KEYS[mealId]}`;
      await storage.updateManualTodayTask(taskId, { done: registered ? 1 : 0 });
    }
  }

  function mealTrackerDaysBetween(a: string, b: string): number {
    const [ay, am, ad] = a.split("-").map(Number);
    const [by, bm, bd] = b.split("-").map(Number);
    const dateA = new Date(ay, am - 1, ad);
    const dateB = new Date(by, bm - 1, bd);
    return Math.round((dateB.getTime() - dateA.getTime()) / 86400000);
  }

  function groupMealTrackerCustomOptions(options: { mealKind: string; categoryKey: string; name: string }[]): Record<string, string[]> {
    const grouped: Record<string, string[]> = {};
    options.forEach((o) => {
      const key = `${o.mealKind}:${o.categoryKey}`;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(o.name);
    });
    return grouped;
  }

  app.get("/api/meal-tracker/today", requireAuth, async (req, res) => {
    try {
      const { date } = req.query;
      if (!date) return res.status(400).json({ message: "date es requerido (formato YYYY-MM-DD)" });

      let day = await storage.getMealTrackerDay(req.userId!, date as string);
      if (!day) {
        day = await storage.upsertMealTrackerDay(req.userId!, date as string, { meals: {}, regCelebrated: {}, celebrated: false });
      }

      const meta = await storage.getMealTrackerMeta(req.userId!);
      let streak = 0;
      if (meta?.lastCompleteDate) {
        const gap = mealTrackerDaysBetween(meta.lastCompleteDate, date as string);
        streak = (gap === 0 || gap === 1) ? meta.streak : 0;
      }

      res.json({ ...day, streak });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/meal-tracker/custom-options", requireAuth, async (req, res) => {
    try {
      const options = await storage.getMealTrackerCustomOptions(req.userId!);
      res.json(groupMealTrackerCustomOptions(options));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/meal-tracker/toggle", requireAuth, async (req, res) => {
    try {
      const { date, mealId, categoryKey, item } = req.body;
      if (!date || !mealId || !categoryKey || !item) {
        return res.status(400).json({ message: "date, mealId, categoryKey e item son requeridos" });
      }
      const day = await storage.getMealTrackerDay(req.userId!, date);
      const meals: Record<string, Record<string, Record<string, boolean>>> = day?.meals ? JSON.parse(JSON.stringify(day.meals)) : {};
      if (!meals[mealId]) meals[mealId] = {};
      if (!meals[mealId][categoryKey]) meals[mealId][categoryKey] = {};
      meals[mealId][categoryKey][item] = !meals[mealId][categoryKey][item];
      const updated = await storage.upsertMealTrackerDay(req.userId!, date, { meals });
      await syncMealTrackerDefaultTasks(req.userId!, date, meals, true);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/meal-tracker/custom-option", requireAuth, async (req, res) => {
    try {
      const { date, mealId, mealKind, categoryKey, name } = req.body;
      if (!date || !mealId || !mealKind || !categoryKey || !name) {
        return res.status(400).json({ message: "date, mealId, mealKind, categoryKey y name son requeridos" });
      }
      if (mealKind !== "main" && mealKind !== "light") {
        return res.status(400).json({ message: "mealKind inválido" });
      }
      const trimmed = String(name).trim().slice(0, 28);
      if (!trimmed) return res.status(400).json({ message: "name vacío" });

      const existingOptions = await storage.getMealTrackerCustomOptions(req.userId!);
      const alreadyCustom = existingOptions.some(
        (o) => o.mealKind === mealKind && o.categoryKey === categoryKey && o.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (!alreadyCustom) {
        await storage.createMealTrackerCustomOption({ userId: req.userId!, mealKind, categoryKey, name: trimmed });
      }

      const day = await storage.getMealTrackerDay(req.userId!, date);
      const meals: Record<string, Record<string, Record<string, boolean>>> = day?.meals ? JSON.parse(JSON.stringify(day.meals)) : {};
      if (!meals[mealId]) meals[mealId] = {};
      if (!meals[mealId][categoryKey]) meals[mealId][categoryKey] = {};
      meals[mealId][categoryKey][trimmed] = true;
      const updatedDay = await storage.upsertMealTrackerDay(req.userId!, date, { meals });
      await syncMealTrackerDefaultTasks(req.userId!, date, meals, true);

      const options = await storage.getMealTrackerCustomOptions(req.userId!);
      res.json({ day: updatedDay, customOptions: groupMealTrackerCustomOptions(options) });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/meal-tracker/custom-option", requireAuth, async (req, res) => {
    try {
      const { date, mealKind, categoryKey, name } = req.body;
      if (!date || !mealKind || !categoryKey || !name) {
        return res.status(400).json({ message: "date, mealKind, categoryKey y name son requeridos" });
      }
      await storage.deleteMealTrackerCustomOption(req.userId!, mealKind, categoryKey, name);

      // Además de sacarla del catálogo, se destilda hoy en las comidas de ese tipo (si estaba
      // marcada) para no dejar un ítem fantasma coloreando el plato.
      let day = await storage.getMealTrackerDay(req.userId!, date);
      if (day) {
        const meals: Record<string, Record<string, Record<string, boolean>>> = JSON.parse(JSON.stringify(day.meals));
        let changed = false;
        MEAL_TRACKER_MEAL_IDS.forEach((mealId) => {
          const kindOfMeal = (mealId === "almuerzo" || mealId === "cena") ? "main" : "light";
          if (kindOfMeal === mealKind && meals[mealId]?.[categoryKey]?.[name] !== undefined) {
            delete meals[mealId][categoryKey][name];
            changed = true;
          }
        });
        if (changed) {
          day = await storage.upsertMealTrackerDay(req.userId!, date, { meals });
          await syncMealTrackerDefaultTasks(req.userId!, date, meals, true);
        }
      }

      const options = await storage.getMealTrackerCustomOptions(req.userId!);
      res.json({ day, customOptions: groupMealTrackerCustomOptions(options) });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/meal-tracker/mark-registered", requireAuth, async (req, res) => {
    try {
      const { date, mealId } = req.body;
      if (!date || !mealId) return res.status(400).json({ message: "date y mealId son requeridos" });
      const day = await storage.getMealTrackerDay(req.userId!, date);
      if (!day) return res.status(404).json({ message: "Día no encontrado" });
      const regCelebrated = { ...(day.regCelebrated as Record<string, boolean> || {}), [mealId]: true };
      const updated = await storage.upsertMealTrackerDay(req.userId!, date, { regCelebrated });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/meal-tracker/complete-day", requireAuth, async (req, res) => {
    try {
      const { date } = req.body;
      if (!date) return res.status(400).json({ message: "date es requerido" });
      const day = await storage.getMealTrackerDay(req.userId!, date);
      if (!day || day.celebrated || !mealTrackerCoreComplete(day.meals as any)) {
        return res.json({ celebrated: false, streak: 0 });
      }

      const meta = await storage.getMealTrackerMeta(req.userId!);
      const gap = meta?.lastCompleteDate ? mealTrackerDaysBetween(meta.lastCompleteDate, date) : Infinity;
      const newStreak = gap === 1 ? (meta?.streak || 0) + 1 : 1;
      await storage.upsertMealTrackerMeta(req.userId!, { streak: newStreak, lastCompleteDate: date });
      await storage.upsertMealTrackerDay(req.userId!, date, { celebrated: true });

      res.json({ celebrated: true, streak: newStreak });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Historial de comidas para el calendario (un mes por request). Devuelve solo los días que
  // tienen fila (algún registro); los días vacíos simplemente no vienen.
  app.get("/api/meal-tracker/range", requireAuth, async (req, res) => {
    try {
      const { start, end } = req.query;
      if (!start || !end) {
        return res.status(400).json({ message: "start y end son requeridos (formato YYYY-MM-DD)" });
      }
      const days = await storage.getMealTrackerDaysInRange(req.userId!, start as string, end as string);
      res.json(days.map((d) => ({ date: d.date, meals: d.meals, celebrated: d.celebrated })));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/meal-tracker/reset-day", requireAuth, async (req, res) => {
    try {
      const { date } = req.body;
      if (!date) return res.status(400).json({ message: "date es requerido" });
      const updated = await storage.upsertMealTrackerDay(req.userId!, date, { meals: {}, regCelebrated: {}, celebrated: false });
      await syncMealTrackerDefaultTasks(req.userId!, date, {}, true);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ── Platos combinados (sección "Comidas" de desayuno/merienda) ──────────────
  app.get("/api/meal-tracker/dishes", requireAuth, async (req, res) => {
    try {
      const dishes = await storage.getMealTrackerDishes(req.userId!);
      res.json(dishes);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/meal-tracker/dish", requireAuth, async (req, res) => {
    try {
      const { mealKind, name, components } = req.body;
      if (!mealKind || !name || !Array.isArray(components)) {
        return res.status(400).json({ message: "mealKind, name y components son requeridos" });
      }
      if (mealKind !== "main" && mealKind !== "light") {
        return res.status(400).json({ message: "mealKind inválido" });
      }
      const trimmed = String(name).trim().slice(0, 40);
      if (!trimmed) return res.status(400).json({ message: "name vacío" });
      const cleanComponents = (components as any[])
        .filter((c) => c && typeof c.categoryKey === "string" && typeof c.item === "string" && c.item.trim())
        .map((c) => ({ categoryKey: c.categoryKey, item: String(c.item).trim().slice(0, 28) }));
      if (cleanComponents.length === 0) {
        return res.status(400).json({ message: "El plato necesita al menos un componente" });
      }
      const dish = await storage.createMealTrackerDish({ userId: req.userId!, mealKind, name: trimmed, components: cleanComponents });
      const dishes = await storage.getMealTrackerDishes(req.userId!);
      res.json({ dish, dishes });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/meal-tracker/dish", requireAuth, async (req, res) => {
    try {
      const { id } = req.body;
      if (!id) return res.status(400).json({ message: "id es requerido" });
      await storage.deleteMealTrackerDish(req.userId!, id);
      const dishes = await storage.getMealTrackerDishes(req.userId!);
      res.json({ dishes });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Confirmar/des-confirmar un plato: tilda (o destilda) de una todos sus componentes en la
  // comida indicada. active=true al confirmar, active=false al des-confirmar. Además guarda el
  // estado de confirmación del plato en meals._dishState[mealId][dishId], independiente de sus
  // componentes: el plato sigue confirmado aunque después se destilde a mano un componente, y
  // solo se limpia al des-confirmarlo.
  app.post("/api/meal-tracker/apply-dish", requireAuth, async (req, res) => {
    try {
      const { date, mealId, dishId, components, active } = req.body;
      if (!date || !mealId || !Array.isArray(components)) {
        return res.status(400).json({ message: "date, mealId y components son requeridos" });
      }
      const day = await storage.getMealTrackerDay(req.userId!, date);
      const meals: Record<string, Record<string, Record<string, boolean>>> = day?.meals ? JSON.parse(JSON.stringify(day.meals)) : {};
      if (!meals[mealId]) meals[mealId] = {};
      for (const c of components as any[]) {
        if (!c || typeof c.categoryKey !== "string" || typeof c.item !== "string") continue;
        if (!meals[mealId][c.categoryKey]) meals[mealId][c.categoryKey] = {};
        meals[mealId][c.categoryKey][c.item] = !!active;
      }
      if (typeof dishId === "string" && dishId) {
        if (!meals._dishState) meals._dishState = {};
        if (!meals._dishState[mealId]) meals._dishState[mealId] = {};
        if (active) meals._dishState[mealId][dishId] = true;
        else delete meals._dishState[mealId][dishId];
      }
      const updated = await storage.upsertMealTrackerDay(req.userId!, date, { meals });
      await syncMealTrackerDefaultTasks(req.userId!, date, meals, true);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Book Reading Tracker
  app.get("/api/books", requireAuth, async (req, res) => {
    try {
      const archived = req.query.archived === "true";
      const allBooks = await storage.getBooks(req.userId!);
      
      // Filter by archived status
      const filteredBooks = allBooks.filter(book => {
        const isArchived = book.archivedAt !== null;
        return archived ? isArchived : !isArchived;
      });
      
      res.json(filteredBooks);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/books", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const book = await storage.createBook(data);
      res.status(201).json(book);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/books/:id", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      // Verify ownership
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para acceder a este libro" });
      }
      res.json(book);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/books/:id", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      // Verify ownership
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar este libro" });
      }
      
      const updated = await storage.updateBook(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/books/:id", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      // Verify ownership
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar este libro" });
      }
      
      await storage.deleteBook(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/books/:id/archive", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      // Verify ownership
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para archivar este libro" });
      }
      
      const updated = await storage.updateBook(req.params.id, { archivedAt: new Date() });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/books/:id/unarchive", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      // Verify ownership
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para desarchivar este libro" });
      }

      const updated = await storage.updateBook(req.params.id, { archivedAt: null });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Pasa un libro del tracker de Lectura a la Biblioteca (antes: "Experiencias" / archivo).
  // Crea la entrada en book_wishlist y elimina el libro del tracker (sus sesiones caen por cascade).
  app.post("/api/books/:id/to-library", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para mover este libro" });
      }

      const status = ["leido", "no_leido", "en_proceso"].includes(req.body?.status)
        ? req.body.status
        : "leido";

      const item = await storage.createBookWishlistItem({
        userId: req.userId!,
        title: book.title,
        author: book.author || "",
        status,
      });
      await storage.deleteBook(req.params.id);
      res.status(201).json(item);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/books/:id/sessions", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      // Verify ownership
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para acceder a estas sesiones" });
      }
      
      const sessions = await storage.getBookSessions(req.params.id);
      res.json(sessions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/books/:id/sessions", requireAuth, async (req, res) => {
    try {
      const book = await storage.getBook(req.params.id);
      if (!book) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      // Verify ownership
      if (book.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para crear sesiones en este libro" });
      }
      
      const session = await storage.createBookSession({
        bookId: req.params.id,
        userId: req.userId!,
        date: req.body.date,
        page: req.body.page
      });

      // pagesRead lo calcula el cliente contra el máximo registrado antes (re-registrar el
      // mismo día más abajo no cuenta como avance). Un fallo acá no invalida la sesión.
      const pagesRead = Math.round(Number(req.body.pagesRead) || 0);
      if (pagesRead > 0 && (book.sideQuestAreaId || book.sideQuestProjectId)) {
        const unit = book.mode === "chapters"
          ? (pagesRead === 1 ? "capítulo" : "capítulos")
          : (pagesRead === 1 ? "página" : "páginas");
        try {
          await createLoggedSideQuestNode(
            { areaId: book.sideQuestAreaId, projectId: book.sideQuestProjectId },
            req.userId!,
            `Leí ${pagesRead} ${unit} en ${book.title}`,
          );
        } catch (error) {
          console.error("Error creating book side quest node:", error);
        }
      }

      res.status(201).json(session);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Biblioteca (book wishlist)
  const VALID_WISHLIST_STATUS = ["leido", "no_leido", "en_proceso"];

  app.get("/api/book-wishlist", requireAuth, async (req, res) => {
    try {
      const items = await storage.getBookWishlist(req.userId!);
      res.json(items);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/book-wishlist", requireAuth, async (req, res) => {
    try {
      const title = String(req.body.title || "").trim();
      if (!title) {
        return res.status(400).json({ message: "El título es obligatorio" });
      }
      const status = VALID_WISHLIST_STATUS.includes(req.body.status) ? req.body.status : "no_leido";
      const item = await storage.createBookWishlistItem({
        userId: req.userId!,
        title,
        author: String(req.body.author || "").trim(),
        status,
      });
      res.status(201).json(item);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/book-wishlist/:id", requireAuth, async (req, res) => {
    try {
      const item = await storage.getBookWishlistItem(req.params.id);
      if (!item) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      if (item.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar este libro" });
      }
      const patch: Record<string, any> = {};
      if (req.body.title !== undefined) patch.title = String(req.body.title).trim();
      if (req.body.author !== undefined) patch.author = String(req.body.author).trim();
      if (req.body.status !== undefined && VALID_WISHLIST_STATUS.includes(req.body.status)) {
        patch.status = req.body.status;
      }
      const updated = await storage.updateBookWishlistItem(req.params.id, patch);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/book-wishlist/:id", requireAuth, async (req, res) => {
    try {
      const item = await storage.getBookWishlistItem(req.params.id);
      if (!item) {
        return res.status(404).json({ message: "Libro no encontrado" });
      }
      if (item.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar este libro" });
      }
      await storage.deleteBookWishlistItem(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Metas Financieras ============
  app.get("/api/financial-goals", requireAuth, async (req, res) => {
    try {
      const goals = await storage.getFinancialGoals(req.userId!);
      res.json(goals);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/financial-goals", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const goal = await storage.createFinancialGoal(data);
      res.status(201).json(goal);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/financial-goals/:id", requireAuth, async (req, res) => {
    try {
      const goal = await storage.getFinancialGoal(req.params.id);
      if (!goal) {
        return res.status(404).json({ message: "Meta no encontrada" });
      }
      if (goal.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para acceder a esta meta" });
      }
      res.json(goal);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/financial-goals/:id", requireAuth, async (req, res) => {
    try {
      const goal = await storage.getFinancialGoal(req.params.id);
      if (!goal) {
        return res.status(404).json({ message: "Meta no encontrada" });
      }
      if (goal.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar esta meta" });
      }
      const updated = await storage.updateFinancialGoal(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/financial-goals/:id", requireAuth, async (req, res) => {
    try {
      const goal = await storage.getFinancialGoal(req.params.id);
      if (!goal) {
        return res.status(404).json({ message: "Meta no encontrada" });
      }
      if (goal.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar esta meta" });
      }
      await storage.deleteFinancialGoal(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Presupuesto (budget quarters) ============
  app.get("/api/budget-quarters", requireAuth, async (req, res) => {
    try {
      const quarters = await storage.getBudgetQuarters(req.userId!);
      res.json(quarters);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/budget-quarters", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const quarter = await storage.createBudgetQuarter(data);
      res.status(201).json(quarter);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/budget-quarters/:id", requireAuth, async (req, res) => {
    try {
      const quarter = await storage.getBudgetQuarter(req.params.id);
      if (!quarter) {
        return res.status(404).json({ message: "Carga de presupuesto no encontrada" });
      }
      if (quarter.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar esta carga de presupuesto" });
      }
      const updated = await storage.updateBudgetQuarter(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/budget-quarters/:id", requireAuth, async (req, res) => {
    try {
      const quarter = await storage.getBudgetQuarter(req.params.id);
      if (!quarter) {
        return res.status(404).json({ message: "Carga de presupuesto no encontrada" });
      }
      if (quarter.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar esta carga de presupuesto" });
      }
      await storage.deleteBudgetQuarter(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Presupuesto por categorías ============
  app.get("/api/budget-categories", requireAuth, async (req, res) => {
    try {
      const categories = await storage.getBudgetCategories(req.userId!);
      res.json(categories);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/budget-categories", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const category = await storage.createBudgetCategory(data);
      res.status(201).json(category);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/budget-categories/:id", requireAuth, async (req, res) => {
    try {
      const category = await storage.getBudgetCategory(req.params.id);
      if (!category) {
        return res.status(404).json({ message: "Categoría no encontrada" });
      }
      if (category.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar esta categoría" });
      }
      const updated = await storage.updateBudgetCategory(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/budget-categories/:id", requireAuth, async (req, res) => {
    try {
      const category = await storage.getBudgetCategory(req.params.id);
      if (!category) {
        return res.status(404).json({ message: "Categoría no encontrada" });
      }
      if (category.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar esta categoría" });
      }
      await storage.deleteBudgetCategory(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Importar finanzas con IA (PDF / Excel / CSV) ============
  // Solo lee el archivo y devuelve lo que encontró sumado por mes; no guarda nada. El cliente
  // muestra la vista previa y, si el usuario confirma, carga los meses con las rutas de siempre.
  app.post("/api/finance/ai-import", requireAuth, (req, res) => {
    const MAX_BYTES = 20 * 1024 * 1024;
    let bb: ReturnType<typeof Busboy>;
    try {
      bb = Busboy({ headers: req.headers, limits: { files: 1, fileSize: MAX_BYTES } });
    } catch {
      return res.status(400).json({ message: "Mandá el archivo como formulario (multipart/form-data)." });
    }
    let upload: { buffer: Buffer; filename: string; mimeType: string } | null = null;
    let tooLarge = false;

    bb.on("file", (_field: string, file: any, info: any) => {
      const chunks: Buffer[] = [];
      file.on("data", (chunk: Buffer) => chunks.push(chunk));
      file.on("limit", () => {
        tooLarge = true;
      });
      file.on("end", () => {
        upload = { buffer: Buffer.concat(chunks), filename: info.filename || "archivo", mimeType: info.mimeType || "" };
      });
    });

    bb.on("close", async () => {
      if (tooLarge) return res.status(413).json({ message: "El archivo no puede pesar más de 20 MB." });
      if (!upload || !upload.buffer.length) return res.status(400).json({ message: "No se recibió ningún archivo." });
      try {
        // Además del archivo, la IA recibe solo los nombres de categorías e ingresos ya cargados,
        // para reutilizarlos en lugar de crear duplicados.
        const result = await importFinanceFile(upload, await financeCategoryNames(req.userId!));
        res.json(result);
      } catch (error: any) {
        if (error instanceof FinanceAiError) return res.status(error.status).json({ message: error.message });
        console.error("[finance ai-import]", error);
        res.status(500).json({ message: "No se pudo procesar el archivo: " + (error?.message || "error desconocido") });
      }
    });

    bb.on("error", (error: any) => {
      res.status(400).json({ message: "Error al leer el archivo: " + error.message });
    });

    req.pipe(bb);
  });

  // Chat de finanzas: preguntas sobre el historial y recomendaciones. La conversación vive en el
  // cliente (no se guarda); cada pregunta manda el historial del chat y el servidor agrega los datos.
  app.post("/api/finance/ai-chat", requireAuth, async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Mensaje inválido." });
    try {
      res.json(await financeChat(req.userId!, parsed.data));
    } catch (error: any) {
      if (error instanceof FinanceAiError) return res.status(error.status).json({ message: error.message });
      console.error("[finance ai-chat]", error);
      res.status(500).json({ message: "No se pudo responder: " + (error?.message || "error desconocido") });
    }
  });

  // ============ Ingresos (activos / pasivos) ============
  app.get("/api/income-sources", requireAuth, async (req, res) => {
    try {
      const sources = await storage.getIncomeSources(req.userId!);
      res.json(sources);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/income-sources", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const source = await storage.createIncomeSource(data);
      res.status(201).json(source);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/income-sources/:id", requireAuth, async (req, res) => {
    try {
      const source = await storage.getIncomeSource(req.params.id);
      if (!source) {
        return res.status(404).json({ message: "Ingreso no encontrado" });
      }
      if (source.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar este ingreso" });
      }
      const updated = await storage.updateIncomeSource(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/income-sources/:id", requireAuth, async (req, res) => {
    try {
      const source = await storage.getIncomeSource(req.params.id);
      if (!source) {
        return res.status(404).json({ message: "Ingreso no encontrado" });
      }
      if (source.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar este ingreso" });
      }
      await storage.deleteIncomeSource(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Cotización del dólar ============
  app.get("/api/dollar-rates", requireAuth, async (req, res) => {
    try {
      const rates = await storage.getDollarRates(req.userId!);
      res.json(rates);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/dollar-rates", requireAuth, async (req, res) => {
    try {
      const data = { ...req.body, userId: req.userId };
      const rate = await storage.createDollarRate(data);
      res.status(201).json(rate);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/dollar-rates/:id", requireAuth, async (req, res) => {
    try {
      const rate = await storage.getDollarRate(req.params.id);
      if (!rate) {
        return res.status(404).json({ message: "Cotización no encontrada" });
      }
      if (rate.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar esta cotización" });
      }
      const updated = await storage.updateDollarRate(req.params.id, req.body);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Estrategias de ahorro (misiones) ============
  app.get("/api/saving-missions", requireAuth, async (req, res) => {
    try {
      const missions = await storage.getSavingMissions(req.userId!);
      res.json(missions);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/saving-missions", requireAuth, async (req, res) => {
    try {
      const title = String(req.body.title || "").trim();
      if (!title) {
        return res.status(400).json({ message: "La misión necesita un título" });
      }
      const mission = await storage.createSavingMission({
        userId: req.userId!,
        title,
        emoji: String(req.body.emoji || "🎯"),
        amount: Math.max(0, Number(req.body.amount) || 0),
        done: !!req.body.done,
        completedAt: req.body.done ? new Date() : null,
        repeatable: !!req.body.repeatable,
        seriesId: typeof req.body.seriesId === "string" && req.body.seriesId ? req.body.seriesId : null,
      });
      res.status(201).json(mission);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/saving-missions/:id", requireAuth, async (req, res) => {
    try {
      const mission = await storage.getSavingMission(req.params.id);
      if (!mission) {
        return res.status(404).json({ message: "Misión no encontrada" });
      }
      if (mission.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar esta misión" });
      }
      const patch: Record<string, unknown> = {};
      if (typeof req.body.title === "string" && req.body.title.trim()) patch.title = req.body.title.trim();
      if (typeof req.body.emoji === "string") patch.emoji = req.body.emoji;
      if (typeof req.body.amount === "number" && Number.isFinite(req.body.amount)) patch.amount = Math.max(0, req.body.amount);
      if (typeof req.body.repeatable === "boolean") patch.repeatable = req.body.repeatable;
      if (typeof req.body.done === "boolean" && req.body.done !== mission.done) {
        patch.done = req.body.done;
        patch.completedAt = req.body.done ? new Date() : null;
      }
      const updated = await storage.updateSavingMission(req.params.id, patch);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/saving-missions/:id", requireAuth, async (req, res) => {
    try {
      const mission = await storage.getSavingMission(req.params.id);
      if (!mission) {
        return res.status(404).json({ message: "Misión no encontrada" });
      }
      if (mission.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para borrar esta misión" });
      }
      await storage.deleteSavingMission(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Ingresos personales ============
  const parseIncomeBody = (body: any) => {
    const patch: Record<string, unknown> = {};
    if (typeof body.source === "string" && body.source.trim()) patch.source = body.source.trim();
    if (typeof body.amount === "number" && isFinite(body.amount) && body.amount >= 0) patch.amount = body.amount;
    if (typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) patch.date = body.date;
    if (body.note === null || typeof body.note === "string") patch.note = body.note ? String(body.note).trim() || null : null;
    return patch;
  };

  app.get("/api/personal-incomes", requireAuth, async (req, res) => {
    try {
      const incomes = await storage.getPersonalIncomes(req.userId!);
      res.json(incomes);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/personal-incomes", requireAuth, async (req, res) => {
    try {
      const data = parseIncomeBody(req.body);
      if (!data.source || data.amount === undefined || !data.date) {
        return res.status(400).json({ message: "El ingreso necesita concepto, monto y fecha" });
      }
      const income = await storage.createPersonalIncome({ ...(data as any), userId: req.userId! });
      res.status(201).json(income);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/personal-incomes/:id", requireAuth, async (req, res) => {
    try {
      const income = await storage.getPersonalIncome(req.params.id);
      if (!income) {
        return res.status(404).json({ message: "Ingreso no encontrado" });
      }
      if (income.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar este ingreso" });
      }
      const updated = await storage.updatePersonalIncome(req.params.id, parseIncomeBody(req.body));
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/personal-incomes/:id", requireAuth, async (req, res) => {
    try {
      const income = await storage.getPersonalIncome(req.params.id);
      if (!income) {
        return res.status(404).json({ message: "Ingreso no encontrado" });
      }
      if (income.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para borrar este ingreso" });
      }
      await storage.deletePersonalIncome(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Preguntas (question problems + chained items) ============
  app.get("/api/question-problems", requireAuth, async (req, res) => {
    try {
      const problems = await storage.getQuestionProblems(req.userId!);
      res.json(problems);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/question-problems", requireAuth, async (req, res) => {
    try {
      const areaId = String(req.body.areaId || "").trim();
      const projectId = String(req.body.projectId || "").trim();
      if (!areaId && !projectId) {
        return res.status(400).json({ message: "El área o el quest son obligatorios" });
      }
      const problem = await storage.createQuestionProblem({
        userId: req.userId!,
        areaId: areaId || null,
        projectId: projectId || null,
        text: String(req.body.text || "").trim(),
      });
      res.status(201).json({ ...problem, items: [] });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/question-problems/:id", requireAuth, async (req, res) => {
    try {
      const problem = await storage.getQuestionProblem(req.params.id);
      if (!problem) {
        return res.status(404).json({ message: "Problema no encontrado" });
      }
      if (problem.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar este problema" });
      }
      const patch: Record<string, any> = {};
      if (req.body.text !== undefined) patch.text = String(req.body.text).trim();
      if (req.body.goal !== undefined) patch.goal = String(req.body.goal).trim();
      if (req.body.found !== undefined) patch.foundAt = req.body.found ? new Date() : null;
      const updated = await storage.updateQuestionProblem(req.params.id, patch);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/question-problems/:id", requireAuth, async (req, res) => {
    try {
      const problem = await storage.getQuestionProblem(req.params.id);
      if (!problem) {
        return res.status(404).json({ message: "Problema no encontrado" });
      }
      if (problem.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar este problema" });
      }
      await storage.deleteQuestionProblem(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/question-problems/:id/items", requireAuth, async (req, res) => {
    try {
      const problem = await storage.getQuestionProblem(req.params.id);
      if (!problem) {
        return res.status(404).json({ message: "Problema no encontrado" });
      }
      if (problem.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar este problema" });
      }
      const item = await storage.createQuestionItem({
        userId: req.userId!,
        problemId: problem.id,
        question: String(req.body.question || "").trim(),
        answer: String(req.body.answer || "").trim(),
        action: String(req.body.action || "").trim(),
      });
      res.status(201).json(item);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/question-items/:id", requireAuth, async (req, res) => {
    try {
      const item = await storage.getQuestionItem(req.params.id);
      if (!item) {
        return res.status(404).json({ message: "Pregunta no encontrada" });
      }
      if (item.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para modificar esta pregunta" });
      }
      const patch: Record<string, any> = {};
      if (req.body.question !== undefined) patch.question = String(req.body.question).trim();
      if (req.body.answer !== undefined) patch.answer = String(req.body.answer).trim();
      if (req.body.action !== undefined) patch.action = String(req.body.action).trim();
      const updated = await storage.updateQuestionItem(req.params.id, patch);
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/question-items/:id", requireAuth, async (req, res) => {
    try {
      const item = await storage.getQuestionItem(req.params.id);
      if (!item) {
        return res.status(404).json({ message: "Pregunta no encontrada" });
      }
      if (item.userId !== req.userId) {
        return res.status(403).json({ message: "No tienes permiso para eliminar esta pregunta" });
      }
      await storage.deleteQuestionItem(req.params.id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Evidence Board (Diario de pistas) ============
  // Todo el tablero (casos, pistas, hilos, vista) se guarda como un único blob JSON por
  // usuario -- lo trae y lo guarda tal cual, sin validar su forma interna (la define el propio
  // tablero en client/src/components/evidence-board/board.html). Esto es lo que permite que el
  // mismo caso aparezca sincronizado en cualquier dispositivo donde el usuario inicie sesión.
  app.get("/api/evidence-board", requireAuth, async (req, res) => {
    try {
      const row = await storage.getEvidenceBoard(req.userId!);
      res.json({ state: row?.state ?? null, updatedAt: row?.updatedAt ?? null });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/evidence-board", requireAuth, async (req, res) => {
    try {
      if (req.body.state === undefined) {
        return res.status(400).json({ message: "Falta el estado del tablero" });
      }
      const row = await storage.upsertEvidenceBoard(req.userId!, req.body.state);
      res.json({ state: row.state, updatedAt: row.updatedAt });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ============ Objetivos (corto / mediano / largo plazo) ============
  // Todas las listas del usuario, para la tab "Objetivos" del Journal.
  app.get("/api/life-goals", requireAuth, async (req, res) => {
    try {
      const rows = await storage.getAllLifeGoals(req.userId!);
      res.json(rows.map((row) => ({
        sourceType: row.sourceType,
        sourceId: row.sourceId,
        shortTerm: row.shortTerm,
        mediumTerm: row.mediumTerm,
        longTerm: row.longTerm,
        completed: row.completed,
      })));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/life-goals/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        return res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
      }
      const row = await storage.getLifeGoals(req.userId!, type, sourceId);
      res.json({ shortTerm: row?.shortTerm ?? [], mediumTerm: row?.mediumTerm ?? [], longTerm: row?.longTerm ?? [], completed: row?.completed ?? [] });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/life-goals/:type/:sourceId", requireAuth, async (req, res) => {
    try {
      const { type, sourceId } = req.params;
      if (type !== "area" && type !== "project") {
        return res.status(400).json({ message: "Invalid type. Must be 'area' or 'project'" });
      }
      const goalItem = z.object({
        id: z.string(),
        text: z.string(),
        targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        milestones: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
        milestonesDone: z.number().int().min(0).optional(),
      });
      const parsed = z.object({
        shortTerm: z.array(goalItem).default([]),
        mediumTerm: z.array(goalItem),
        longTerm: z.array(goalItem),
        completed: z.array(z.object({
          id: z.string(),
          text: z.string(),
          horizon: z.enum(["short", "medium", "long"]),
          completedAt: z.string(),
          item: goalItem.optional(),
        })).default([]),
      }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Objetivos inválidos" });
      }
      const row = await storage.upsertLifeGoals(req.userId!, type, sourceId, parsed.data);
      res.json({ shortTerm: row.shortTerm, mediumTerm: row.mediumTerm, longTerm: row.longTerm, completed: row.completed });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Admin: Fix all node statuses consistent with unlockedLevel
  app.post("/api/admin/fix-statuses", async (req, res) => {
    try {
      // Get all areas and recalculate
      const allAreas = await db.select().from(areas);
      let fixedCount = 0;
      const fixes: string[] = [];

      for (const area of allAreas) {
        const unlockedLevel = area.unlockedLevel || 1;
        const allSkills = await db.select().from(skills).where(eq(skills.areaId, area.id));
        
        if (allSkills.length === 0) continue;

        // Group by level
        const skillsByLevel = new Map<number, typeof allSkills>();
        for (const skill of allSkills) {
          const lv = skill.level || 1;
          if (!skillsByLevel.has(lv)) skillsByLevel.set(lv, []);
          skillsByLevel.get(lv)!.push(skill);
        }

        // Process each level
        for (const [lvl, lvlSkills] of skillsByLevel) {
          const sortedByPosition = [...lvlSkills].sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
          let foundFirstAvailable = false;

          for (const skill of sortedByPosition) {
            let newStatus: "mastered" | "available" | "locked";

            if (lvl < unlockedLevel) {
              newStatus = "mastered";
            } else if (lvl === unlockedLevel) {
              if (skill.levelPosition === 1) {
                newStatus = "mastered";
              } else if (!foundFirstAvailable && skill.status !== "mastered") {
                newStatus = "available";
                foundFirstAvailable = true;
              } else {
                newStatus = "locked";
              }
            } else {
              newStatus = "locked";
            }

            if (skill.status !== newStatus) {
              await db.update(skills).set({ status: newStatus }).where(eq(skills.id, skill.id));
              fixedCount++;
              fixes.push(`${area.name} L${lvl}: ${skill.title || "(empty)"} ${skill.status}→${newStatus}`);
            }
          }
        }
      }

      // Get all projects and recalculate
      const allProjects = await db.select().from(projects);
      for (const project of allProjects) {
        const unlockedLevel = project.unlockedLevel || 1;
        const allSkills = await db.select().from(skills).where(eq(skills.projectId, project.id));
        
        if (allSkills.length === 0) continue;

        // Group by level
        const skillsByLevel = new Map<number, typeof allSkills>();
        for (const skill of allSkills) {
          const lv = skill.level || 1;
          if (!skillsByLevel.has(lv)) skillsByLevel.set(lv, []);
          skillsByLevel.get(lv)!.push(skill);
        }

        // Process each level
        for (const [lvl, lvlSkills] of skillsByLevel) {
          const sortedByPosition = [...lvlSkills].sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
          let foundFirstAvailable = false;

          for (const skill of sortedByPosition) {
            let newStatus: "mastered" | "available" | "locked";

            if (lvl < unlockedLevel) {
              newStatus = "mastered";
            } else if (lvl === unlockedLevel) {
              if (skill.levelPosition === 1) {
                newStatus = "mastered";
              } else if (!foundFirstAvailable && skill.status !== "mastered") {
                newStatus = "available";
                foundFirstAvailable = true;
              } else {
                newStatus = "locked";
              }
            } else {
              newStatus = "locked";
            }

            if (skill.status !== newStatus) {
              await db.update(skills).set({ status: newStatus }).where(eq(skills.id, skill.id));
              fixedCount++;
              fixes.push(`${project.name} L${lvl}: ${skill.title || "(empty)"} ${skill.status}→${newStatus}`);
            }
          }
        }
      }

      res.json({ 
        message: `✅ Recalculación completada. ${fixedCount} nodos corregidos.`,
        fixedCount,
        fixes: fixes.slice(0, 50) // Return first 50 fixes
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // Migration: Fix locked nodes with mastered predecessors
  app.post("/api/migrations/fix-locked-nodes", async (req, res) => {
    try {
      console.log("[migration/fix-locked-nodes] Starting migration...");
      let fixedCount = 0;
      const fixes: string[] = [];

      const normalizeLevelSkills = async (
        ownerLabel: string,
        level: number,
        levelSkills: typeof skills.$inferSelect[]
      ) => {
        const sortedByPosition = [...levelSkills].sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
        if (sortedByPosition.length === 0) return;

        const lastSkill = sortedByPosition[sortedByPosition.length - 1];

        for (let index = 0; index < sortedByPosition.length; index++) {
          const skill = sortedByPosition[index];
          const predecessor = index > 0 ? sortedByPosition[index - 1] : null;
          const expectedIsFinalNode = skill.id === lastSkill.id ? 1 : 0;
          const currentDeps = typeof skill.dependencies === "string"
            ? JSON.parse(skill.dependencies)
            : (skill.dependencies || []);
          const expectedDeps = predecessor ? [predecessor.id] : [];

          if ((skill.isFinalNode || 0) !== expectedIsFinalNode) {
            await db.update(skills)
              .set({ isFinalNode: expectedIsFinalNode as 0 | 1 })
              .where(eq(skills.id, skill.id));
            fixedCount++;
            fixes.push(`${ownerLabel} Level ${level}: isFinalNode fixed for "${skill.title || "(empty)"}" -> ${expectedIsFinalNode}`);
          }

          const depsNeedFix =
            currentDeps.length !== expectedDeps.length ||
            currentDeps.some((depId: string, depIndex: number) => depId !== expectedDeps[depIndex]);

          if (depsNeedFix) {
            await db.update(skills)
              .set({ dependencies: expectedDeps })
              .where(eq(skills.id, skill.id));
            fixedCount++;
            fixes.push(`${ownerLabel} Level ${level}: dependencies fixed for "${skill.title || "(empty)"}"`);
          }

          if (
            predecessor &&
            predecessor.status === "mastered" &&
            skill.status === "locked" &&
            skill.manualLock !== 1
          ) {
            await db.update(skills)
              .set({ status: "available" })
              .where(eq(skills.id, skill.id));
            fixedCount++;
            fixes.push(`${ownerLabel} Level ${level}: "${skill.title || "(empty)"}" locked→available`);
          }
        }
      };

      // Process all areas
      const allAreas = await db.select().from(areas);
      for (const area of allAreas) {
        const areaSkills = await db.select().from(skills).where(eq(skills.areaId, area.id));
        
        // Group by level
        const skillsByLevel = new Map<number, typeof areaSkills>();
        for (const skill of areaSkills) {
          const lv = skill.level || 1;
          if (!skillsByLevel.has(lv)) skillsByLevel.set(lv, []);
          skillsByLevel.get(lv)!.push(skill);
        }

        // Process each level
        for (const [lvl, lvlSkills] of skillsByLevel) {
          await normalizeLevelSkills(`Area "${area.name}"`, lvl, lvlSkills);
        }
      }

      // Process all projects
      const allProjects = await db.select().from(projects);
      for (const project of allProjects) {
        const projectSkills = await db.select().from(skills).where(eq(skills.projectId, project.id));
        
        // Group by level
        const skillsByLevel = new Map<number, typeof projectSkills>();
        for (const skill of projectSkills) {
          const lv = skill.level || 1;
          if (!skillsByLevel.has(lv)) skillsByLevel.set(lv, []);
          skillsByLevel.get(lv)!.push(skill);
        }

        // Process each level
        for (const [lvl, lvlSkills] of skillsByLevel) {
          await normalizeLevelSkills(`Project "${project.name}"`, lvl, lvlSkills);
        }
      }

      console.log(`[migration/fix-locked-nodes] ✅ Completed. Fixed ${fixedCount} nodes.`);
      res.json({
        message: `✅ Migración completada. ${fixedCount} nodos corregidos.`,
        fixedCount,
        fixes: fixes.slice(0, 100)
      });
    } catch (error: any) {
      console.error("[migration/fix-locked-nodes] ERROR:", error);
      res.status(500).json({ message: error.message });
    }
  });

  return httpServer;
}
