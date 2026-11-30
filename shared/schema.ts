import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, boolean, jsonb, timestamp, doublePrecision, bigint } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Link de un hábito/tracker/registro/práctica a un componente corporal de fuerza/flexibilidad.
// Reusado como jsonb array en las 4 tablas que linkean a progreso corporal (ver body_links).
export interface BodyLink {
  zone: "brazos" | "abdomen" | "piernas" | "mente";
  dimension: "fuerza" | "flex";
}

export const users = pgTable("users", {
  id: varchar("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  profileMission: text("profile_mission").default(""),
  profileValues: text("profile_values").default(""),
  profileLikes: text("profile_likes").default(""),
  profileAbout: text("profile_about").default(""),
  // Orden manual del Progress Tracker (claves `${type}-${id}`). Vive en el servidor para
  // que el tracker y el menú de áreas se vean igual en todos los dispositivos.
  trackerOrder: jsonb("tracker_order").notNull().$type<string[]>().default([]),
  // Mapa de habilidades radial (public/mapa-habilidades.html): áreas, mapas y selección actual.
  // Vive en el servidor para que los cambios hechos en un dispositivo aparezcan en los demás.
  radarMaps: jsonb("radar_maps").$type<Record<string, unknown>>(),
});

export const sessions = pgTable("sessions", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
});

export const areas = pgTable("areas", {
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  id: varchar("id").primaryKey(),
  name: text("name").notNull(),
  icon: text("icon").notNull(),
  color: text("color").notNull(),
  description: text("description").notNull(),
  unlockedLevel: integer("unlocked_level").notNull().default(1),
  nextLevelToAssign: integer("next_level_to_assign").notNull().default(1),
  levelSubtitles: jsonb("level_subtitles").notNull().$type<Record<string, string>>().default({}),
  levelSubtitleDescriptions: jsonb("level_subtitle_descriptions").notNull().$type<Record<string, string>>().default({}),
  archived: integer("archived").$type<0 | 1>().default(0),
  endOfAreaLevel: integer("end_of_area_level"),
  // Cumbres: niveles cuyo nodo final marca el fin de un tramo (celebra, pero NO termina el área/quest).
  milestoneLevels: jsonb("milestone_levels").$type<number[]>().default([]),
  // Nombre de cada cumbre, por nivel (se elige al marcar la cumbre).
  milestoneTitles: jsonb("milestone_titles").$type<Record<string, string>>().default({}),
  currentXp: integer("current_xp").notNull().default(0),
  // "Próximos": quest queued for later, hidden from the menu until activated.
  upcoming: integer("upcoming").$type<0 | 1>().default(0),
  // When set, the quest auto-activates (leaves Próximos) once this moment passes.
  scheduledUnlockAt: timestamp("scheduled_unlock_at"),
});

export const skills = pgTable("skills", {
  id: varchar("id").primaryKey(),
  areaId: varchar("area_id").references(() => areas.id, { onDelete: "cascade" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "cascade" }),
  parentSkillId: varchar("parent_skill_id"),
  title: text("title").notNull(),
  action: text("action").notNull().default(""),
  description: text("description").notNull(),
  feedback: text("feedback").default(""),
  status: text("status").notNull(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  dependencies: jsonb("dependencies").notNull().$type<string[]>(),
  manualLock: integer("manual_lock").$type<0 | 1>().default(0),
  isFinalNode: integer("is_final_node").$type<0 | 1>().default(0),
  isAutoComplete: integer("is_auto_complete").$type<0 | 1>().default(0),
  hasCompletionStar: integer("has_completion_star").$type<0 | 1>().default(0),
  // SideQuest node: not part of the level's title, but done along the way and it grew the area.
  isSideQuest: integer("is_side_quest").$type<0 | 1>().default(0),
  // Reflexión node: works like a regular node, but is drawn with a note icon instead of the dot.
  isReflection: integer("is_reflection").$type<0 | 1>().default(0),
  // Reflexión: the full question / context ("Planteo") and the dated entries written from the node pop-up.
  reflectionPrompt: text("reflection_prompt").default(""),
  reflectionEntries: jsonb("reflection_entries").$type<{ date: string; time?: string; text: string }[]>().default([]),
  level: integer("level").notNull().default(1),
  levelPosition: integer("level_position").notNull().default(1),
  experiencePoints: integer("experience_points").default(0),
  plannedDate: text("planned_date"),
  plannedDuration: integer("planned_duration"),
  // 1 = plannedDuration lo puso el usuario a mano; 0 = vino del reparto automático del tiempo de
  // su nodo padre en "Tareas de hoy" (los repartos nunca tocan los puestos a mano).
  plannedDurationManual: integer("planned_duration_manual").$type<0 | 1>().default(0),
  // Hora límite ("HH:MM") con la que se calculó plannedDuration en "Tareas de hoy" (minutos que
  // faltaban desde ese momento hasta esa hora). Se muestra como "· 60min (hasta 5pm)".
  plannedDeadline: varchar("planned_deadline"),
  // Hora ("HH:MM") a la que empieza en "Tareas de hoy": al llegar pasa sola a ser la tarea de "Ahora".
  plannedStartTime: varchar("planned_start_time"),
  completedAt: timestamp("completed_at"),
});

export const projects = pgTable("projects", {
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  id: varchar("id").primaryKey(),
  name: text("name").notNull(),
  icon: text("icon").notNull(),
  description: text("description").notNull(),
  unlockedLevel: integer("unlocked_level").notNull().default(1),
  nextLevelToAssign: integer("next_level_to_assign").notNull().default(1),
  levelSubtitles: jsonb("level_subtitles").notNull().$type<Record<string, string>>().default({}),
  levelSubtitleDescriptions: jsonb("level_subtitle_descriptions").notNull().$type<Record<string, string>>().default({}),
  archived: integer("archived").$type<0 | 1>().default(0),
  questType: text("quest_type").$type<"main" | "side" | "emergent" | "experience">().default("main"),
  endOfAreaLevel: integer("end_of_area_level"),
  // Cumbres: niveles cuyo nodo final marca el fin de un tramo (celebra, pero NO termina el área/quest).
  milestoneLevels: jsonb("milestone_levels").$type<number[]>().default([]),
  // Nombre de cada cumbre, por nivel (se elige al marcar la cumbre).
  milestoneTitles: jsonb("milestone_titles").$type<Record<string, string>>().default({}),
  currentXp: integer("current_xp").notNull().default(0),
  // "Próximos": quest queued for later, hidden from the menu until activated.
  upcoming: integer("upcoming").$type<0 | 1>().default(0),
  // When set, the quest auto-activates (leaves Próximos) once this moment passes.
  scheduledUnlockAt: timestamp("scheduled_unlock_at"),
});

export const journalCharacters = pgTable("journal_characters", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  action: text("action").notNull().default(""),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
});

export const journalPlaces = pgTable("journal_places", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  action: text("action").notNull().default(""),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
});

export const journalShadows = pgTable("journal_shadows", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  action: text("action").notNull().default(""),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
  defeated: integer("defeated").$type<0 | 1>().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Additional bestiary pages for a beast (beyond its base name/description/image).
// Each page has its own description + image; the beast's name is shared across all pages.
export const journalShadowPages = pgTable("journal_shadow_pages", {
  id: varchar("id").primaryKey(),
  shadowId: varchar("shadow_id").notNull().references(() => journalShadows.id, { onDelete: "cascade" }),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
  pageOrder: integer("page_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const profileValues = pgTable("profile_values", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const profileLikes = pgTable("profile_likes", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const profileExperiences = pgTable("profile_experiences", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  hasHighFailureRisk: boolean("has_high_failure_risk").notNull().default(false),
  isPriority: boolean("is_priority").notNull().default(false),
});

export const profileContributions = pgTable("profile_contributions", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
});

export const sourceDescriptions = pgTable("source_descriptions", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const sourceGrowth = pgTable("source_growth", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  experienceIds: jsonb("experience_ids").notNull().$type<string[]>().default([]), // Experiencias vinculadas a este crecimiento
  contributionIds: jsonb("contribution_ids").notNull().$type<string[]>().default([]), // Contribuciones vinculadas a este crecimiento
});

export const sourceObjectives = pgTable("source_objectives", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const sourceBeliefs = pgTable("source_beliefs", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const sourceVision = pgTable("source_vision", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const sourcePowers = pgTable("source_powers", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  isUnlocked: integer("is_unlocked").$type<0 | 1 | 2>().default(0),
});

export const sourceBugs = pgTable("source_bugs", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  nombre: text("nombre").notNull(),
  // Acción que se busca para reemplazar el error (el título se lee "NOMBRE → ACCIÓN").
  accion: text("accion").notNull().default(""),
  status: text("status").$type<"identificado" | "debugueando" | "debugueado">().notNull().default("identificado"),
  victoryCount: integer("victory_count").notNull().default(0),
  desc: text("desc").notNull().default(""),
  aparece: jsonb("aparece").notNull().$type<string[]>().default([]),
  disparadores: jsonb("disparadores").notNull().$type<string[]>().default([]),
  estrategias: jsonb("estrategias").notNull().$type<string[]>().default([]),
  // "" = sin categoría.
  categoria: text("categoria").$type<"" | "ups" | "stretch" | "alto-riesgo" | "aha">().notNull().default(""),
  // Qué barra muestra: 5 victorias, conteo victorias/empates/derrotas, o ninguna (solo registros).
  barMode: text("bar_mode").$type<"victorias" | "ved" | "ninguna">().notNull().default("victorias"),
  // Marcado a mano como debugueado (desde un registro o la edición): gana sobre la barra.
  manualDebugueado: integer("manual_debugueado").$type<0 | 1>().notNull().default(0),
  // Reflexiones sueltas del error (las de los registros viven en source_bug_records.reflexion).
  reflexiones: jsonb("reflexiones").notNull().$type<SourceBugReflexion[]>().default([]),
  // "error" (bug) o "acierto": los aciertos son lo mismo que los errores (registros, barra,
  // reflexiones), pero se listan aparte (tab y cubo "Aciertos") y no llevan categoría.
  kind: text("kind").$type<"error" | "acierto">().notNull().default("error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type SourceBugReflexion = { id: string; texto: string; fecha: string };

export const sourceBugRecords = pgTable("source_bug_records", {
  id: varchar("id").primaryKey(),
  bugId: varchar("bug_id").notNull().references(() => sourceBugs.id, { onDelete: "cascade" }),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  skillIds: jsonb("skill_ids").notNull().$type<string[]>().default([]),
  bodyLinks: jsonb("body_links").notNull().$type<BodyLink[]>().default([]),
  fecha: varchar("fecha").notNull(),
  situacion: text("situacion").notNull(),
  // Antes "senal" -- unificado con la nomenclatura de los errores del nodo. Puede venir vacío
  // cuando el registro nace de un +10 del nodo (ahí solo hay estrategia), y viceversa.
  disparador: text("disparador").notNull().default(""),
  estrategia: text("estrategia").notNull().default(""),
  resultado: text("resultado").$type<"victoria" | "empate" | "derrota">().notNull().default("empate"),
  reflexion: text("reflexion").notNull().default(""),
  // Título del aprendizaje que se cargó con el registro (también queda en journal_learnings).
  aprendizaje: text("aprendizaje").notNull().default(""),
  // Si el registro se generó desde un +10/-10 de un error de nodo, guarda el id de ese
  // node_error_records para no volver a insertarlo si el confirm se reintenta.
  nodeErrorRecordId: varchar("node_error_record_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ============ NODE ERRORS (tab "Errores" en el nodo, y en el Journal/Quest Diary) ============
// La mayoría son propios de un nodo puntual (skillId) -- viven y mueren con él, igual que
// journal_learnings/journal_tools. Pero también se puede agregar uno directo a un área/proyecto
// (long-press en el fondo de un quest en la tab "Errores" del Journal), sin nodo asociado --
// ahí queda con areaId o projectId en vez de skillId, igual patrón que source_bugs/
// source_powers. Exactamente uno de los tres (skillId/areaId/projectId) debería estar presente.
export const nodeErrors = pgTable("node_errors", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
  nombre: text("nombre").notNull(),
  // "¿Cómo sí?" -- en vez del error, cómo sería la situación que sí se quiere. Se completa al
  // crear el error (o después, al editarlo desde el Journal).
  comoSi: text("como_si").notNull().default(""),
  points: integer("points").notNull().default(0), // -50 a 50, de a pasos de 10 (+10p / -10p)
  confirmed: integer("confirmed").$type<0 | 1>().notNull().default(0), // 0 = recién detectado, sin confirmar todavía
  // Lista de estrategias para combatir este error -- se arma con el tiempo: cada vez que se
  // suman xp (ver node_error_records.estrategia abajo) se puede elegir una ya usada o cargar
  // una nueva, que queda guardada acá para la próxima vez.
  estrategias: jsonb("estrategias").notNull().$type<string[]>().default([]),
  // Espejo de estrategias, pero para cuando se restan xp: qué disparó ese retroceso.
  disparadores: jsonb("disparadores").notNull().$type<string[]>().default([]),
  // Link al source_bug de área/proyecto que representa este error una vez confirmado. Bugs y
  // errores son lo mismo: al confirmar el error se crea (1:1) el bug y sus +10/-10 se vuelcan
  // como registros de ese bug.
  bugId: varchar("bug_id"),
  // Skills/componentes corporales EXTRA que este error puede linkear (opcional, más allá de la
  // flexibilidad mental que crece siempre para todo error) -- solo suman/crecen con un +10, ver
  // POST /api/node-errors/:id/records y su manejo client-side en SkillNode.tsx.
  skillIds: jsonb("skill_ids").notNull().$type<string[]>().default([]),
  bodyLinks: jsonb("body_links").notNull().$type<BodyLink[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const nodeErrorRecords = pgTable("node_error_records", {
  id: varchar("id").primaryKey(),
  errorId: varchar("error_id").notNull().references(() => nodeErrors.id, { onDelete: "cascade" }),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  delta: integer("delta").notNull(), // +10 o -10
  // Estrategia usada para ganar estos +10 -- null en un -10 (ahí no se pide estrategia).
  estrategia: text("estrategia"),
  // Disparador que motivó estos -10 -- null en un +10 (ahí no se pide disparador).
  disparador: text("disparador"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const journalLearnings = pgTable("journal_learnings", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  title: text("title").notNull(),
  sentence: text("sentence").notNull().default(""),
});

// "Estrategias" del Journal: misma forma que journal_learnings (título + descripción, nodo
// opcional). Se cargan desde el cubo "Nuevas estrategias" del modal de feedback post-confirmación.
export const STRATEGY_LABELS = ["para-intentar", "util", "no-util"] as const;
export type StrategyLabel = (typeof STRATEGY_LABELS)[number];
export const journalStrategies = pgTable("journal_strategies", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  title: text("title").notNull(),
  sentence: text("sentence").notNull().default(""),
  // Etiqueta elegida al crearla/usarla (editable desde el Journal). Ver migrations/0075.
  label: text("label").$type<StrategyLabel>().notNull().default("para-intentar"),
  // Veces que se usó en una victoria sobre un error o en un acierto.
  useCount: integer("use_count").notNull().default(0),
  // Área/quest asignada a mano al editarla; manda sobre la que sale de skillId. Ver migrations/0076.
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
});

// "Descubrimientos" del Journal: misma forma que journal_learnings (título + descripción, nodo
// opcional). Se cargan desde el cubo "Nuevo descubrimiento" del modal de feedback post-confirmación.
export const journalDiscoveries = pgTable("journal_discoveries", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  title: text("title").notNull(),
  sentence: text("sentence").notNull().default(""),
  // Área/quest asignada a mano al editarlo; manda sobre la que sale de skillId. Ver migrations/0082.
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
});

// "Me cuesta" del Journal: como journal_learnings (título + descripción) más cuánto cuesta
// (nivel 0-5) y un estado que sale del nivel. Cada cambio de nivel/estado queda en `history`. Con estado
// "no-me-cuesta" la entrada pasa a "Me dejaron de costar". Ver migrations/0083.
export const STRUGGLE_STATUSES = ["me-cuesta-mucho", "me-cuesta-aun", "no-me-cuesta-tanto", "no-me-cuesta"] as const;
export type StruggleStatus = (typeof STRUGGLE_STATUSES)[number];
// El estado sale del nivel (0-5): 0 = no me cuesta, 1-2 = no me cuesta tanto, 3-4 = me cuesta
// aún, 5 = me cuesta mucho aún.
export const struggleStatusForLevel = (level: number): StruggleStatus =>
  level <= 0 ? "no-me-cuesta" : level <= 2 ? "no-me-cuesta-tanto" : level <= 4 ? "me-cuesta-aun" : "me-cuesta-mucho";
export type StruggleHistoryEntry = { at: string; field: "level" | "status"; from: number | string | null; to: number | string };
export const journalStruggles = pgTable("journal_struggles", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  sentence: text("sentence").notNull().default(""),
  level: integer("level").notNull().default(3),
  status: text("status").$type<StruggleStatus>().notNull().default("me-cuesta-aun"),
  history: jsonb("history").notNull().$type<StruggleHistoryEntry[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// "Preguntas" del Journal: misma forma que journal_strategies (título + descripción, nodo
// opcional). Se cargan desde el cubo "Preguntas" del modal de feedback post-confirmación.
export const journalQuestions = pgTable("journal_questions", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  title: text("title").notNull(),
  sentence: text("sentence").notNull().default(""),
  // Nodo Reflexión creado desde esta pregunta (mantener apretado su título en el Journal).
  reflectionSkillId: varchar("reflection_skill_id"),
  // Área/quest asignada a mano desde el Journal; manda sobre la que sale de skillId.
  areaId: varchar("area_id"),
  projectId: varchar("project_id"),
});

export const journalTools = pgTable("journal_tools", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  title: text("title").notNull(),
  sentence: text("sentence").notNull().default(""),
});

export const journalThoughts = pgTable("journal_thoughts", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  skillId: varchar("skill_id"),
  title: text("title").notNull(),
  sentence: text("sentence").notNull().default(""),
});

export const userSkillsProgress = pgTable("user_skills_progress", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  skillName: text("skill_name").notNull(),
  currentXp: integer("current_xp").notNull().default(0),
  level: integer("level").notNull().default(1),
  areaId: varchar("area_id").references(() => areas.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const globalSkills = pgTable("global_skills", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  areaId: varchar("area_id").references(() => areas.id, { onDelete: "cascade" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "cascade" }),
  parentSkillId: varchar("parent_skill_id"),
  currentXp: integer("current_xp").notNull().default(0),
  level: integer("level").notNull().default(1),
  goalXp: integer("goal_xp").notNull().default(0),
  completed: integer("completed").$type<0 | 1>().default(0),
  completedAt: timestamp("completed_at"),
  // Visual customization for the skill's medallion (Journal → Skills grid). All optional/defaulted
  // so pre-existing rows keep rendering a good-looking default ("iron diamond") with no data migration.
  icon: text("icon"), // nullable; key into client/src/lib/skill-icons.ts registry, null = auto-match by name
  shape: text("shape").notNull().default("diamond_classic")
    .$type<"diamond_classic" | "diamond_ornate" | "medallion" | "insignia">(),
  material: text("material").notNull().default("iron")
    .$type<"iron" | "steel" | "silver" | "aged_gold" | "stone" | "leather" | "custom">(),
  rarity: text("rarity").notNull().default("common")
    .$type<"common" | "uncommon" | "rare" | "epic" | "legendary">(),
  accentColor: text("accent_color"), // nullable hex, used when material = 'custom'
  glow: integer("glow").$type<0 | 1>(), // nullable; null = auto-derive from rarity
  nodeSize: text("node_size").notNull().default("normal")
    .$type<"small" | "normal" | "large">(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const habits = pgTable("habits", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  emoji: text("emoji").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  bestStreak: integer("best_streak").notNull().default(0),
  endDate: varchar("end_date"), // YYYY-MM-DD format, nullable for unlimited habits
  areaId: varchar("area_id").references(() => areas.id, { onDelete: "set null" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "set null" }),
  skillId: varchar("skill_id").references(() => globalSkills.id, { onDelete: "set null" }), // Link to global skill for XP rewards
  skillIds: jsonb("skill_ids").notNull().$type<string[]>().default([]), // Multiple skills linked for XP rewards
  bodyLinks: jsonb("body_links").notNull().$type<BodyLink[]>().default([]), // Link a componentes corporales para crecimiento de fuerza/flex
  scheduledDays: jsonb("scheduled_days").notNull().$type<number[]>().default([0,1,2,3,4,5,6]), // Days of week (0=Mon, 6=Sun)
  repeatMode: text("repeat_mode").notNull().default("weekly").$type<"weekly" | "interval" | "monthly">(), // "weekly" = usa scheduledDays, "interval" = cada repeatInterval días desde repeatStartDate, "monthly" = el día repeatMonthDay de cada mes
  repeatInterval: integer("repeat_interval"), // Cada cuántos días (modo "interval")
  repeatMonthDay: integer("repeat_month_day"), // Día del mes 1-31 (modo "monthly"); si el mes es más corto, toca el último día
  repeatStartDate: varchar("repeat_start_date"), // YYYY-MM-DD, desde cuándo se cuentan los X días (modo "interval")
  habitType: text("habit_type").notNull().default("mini").$type<"mini" | "deep">(), // "mini" = corta duración/casi diaria, "deep" = actividades más largas y menos frecuentes
  minMinutes: integer("min_minutes"), // Minutos mínimos sugeridos para la tarea, se muestran junto al hábito en "Tareas de hoy"
  freezeDates: text("freeze_dates").default("[]").notNull(), // Array of frozen dates as JSON string (YYYY-MM-DD format)
  defaultTimeSlots: jsonb("default_time_slots").notNull().$type<("morning" | "midday" | "afternoon" | "night")[]>().default([]), // Franjas horarias por defecto: si tiene una o más, el hábito aparece ahí en el modal de tareas del día sin necesidad de asignarlo día a día (más de una franja = aparece duplicado en cada una)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const habitRecords = pgTable("habit_records", {
  id: varchar("id").primaryKey(),
  habitId: varchar("habit_id").notNull().references(() => habits.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  completed: integer("completed").$type<0 | 1>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const spaceRepetitionPractices = pgTable("space_repetition_practices", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  emoji: text("emoji").notNull(),
  areaId: varchar("area_id").references(() => areas.id, { onDelete: "set null" }),
  skillIds: jsonb("skill_ids").notNull().$type<string[]>().default([]), // Skills linked for XP rewards on interval registration
  bodyLinks: jsonb("body_links").notNull().$type<BodyLink[]>().default([]), // Link a componentes corporales para crecimiento de fuerza/flex
  minMinutes: integer("min_minutes"), // Minutos mínimos sugeridos para la práctica, se muestran junto a ella en "Tareas de hoy"
  startDate: varchar("start_date").notNull(), // YYYY-MM-DD format
  completedIntervals: jsonb("completed_intervals").notNull().$type<number[]>().default([]),
  archived: integer("archived").$type<0 | 1>().default(0),
  endDate: varchar("end_date"), // YYYY-MM-DD format, null if not completed
  level: integer("level").$type<1 | 2>().default(1),
  level1CompletedDate: varchar("level1_completed_date"), // YYYY-MM-DD format, null until L1 complete
  completedIntervalsL2: jsonb("completed_intervals_l2").notNull().$type<number[]>().default([]),
  lostIntervals: text("lost_intervals").notNull().default("[]"),
  lastConfirmedAt: timestamp("last_confirmed_at"), // exact instant of the last confirmed interval; each next interval is due 24h * gap after this, not at the next calendar day
  // Área o quest unido: cada intervalo confirmado crea ahí un nodo SideQuest confirmado (uno u otro, nunca ambos).
  sideQuestAreaId: varchar("side_quest_area_id").references(() => areas.id, { onDelete: "set null" }),
  sideQuestProjectId: varchar("side_quest_project_id").references(() => projects.id, { onDelete: "set null" }),
  // Proyecto (quest) al que pertenece la repetición, para agruparlas por proyecto (el área va en areaId).
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "set null" }),
  // Tipo de repetición: "practice" (práctica general) o "concept" (Repetición de conceptos:
  // al confirmar un intervalo hay que responder el concepto/pregunta, con pistas opcionales).
  repetitionType: text("repetition_type").notNull().$type<SpaceRepetitionType>().default("practice"),
  conceptHints: jsonb("concept_hints").notNull().$type<string[]>().default([]), // Punteo de lo que tiene que decir el concepto
  conceptAnswers: jsonb("concept_answers").notNull().$type<ConceptAnswer[]>().default([]), // Respuestas escritas en cada intervalo confirmado (en "context": un registro por cada vez que sucedió la situación)
  // "Repetición por contexto": la circunstancia que tiene que darse para poder practicarla
  // (p.ej. "cuando surja una discusión"). No depende del tiempo, sino de que la situación suceda.
  contextDescription: text("context_description").notNull().default(""),
  // Niveles (de 5 veces cada uno) necesarios para que una "Repetición por contexto" quede
  // completada y pase a "Conquistados". null = sin meta.
  targetLevels: integer("target_levels"),
  // "Repetición de conceptos" — capa de recuperación activa (CÓMO repasar; el CUÁNDO lo siguen
  // decidiendo los intervalos). Ver client/src/lib/conceptLearning.ts.
  conceptPoints: jsonb("concept_points").notNull().$type<ConceptPoint[]>().default([]), // Puntos con sus pistas (título, palabras clave, pregunta, imagen)
  conceptModelAnswer: text("concept_model_answer").notNull().default(""), // Respuesta completa / contenido original
  conceptLearning: jsonb("concept_learning").$type<Record<string, unknown> | null>(), // Estado adaptativo + historial de sesiones (null = sin sesiones todavía)
  // Logros registrados en tiempo real durante el repaso. Capa independiente: no modifica el
  // dominio ni los indicadores. Ver client/src/lib/conceptAchievements.ts.
  conceptAchievements: jsonb("concept_achievements").notNull().$type<Record<string, unknown>[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type SpaceRepetitionType = "practice" | "concept" | "context";
// Un punto principal de un concepto, con sus distintos tipos de pista.
export interface ConceptPoint {
  id: string;
  title: string;
  explanation?: string; // Desarrollo del punto (opcional)
  keywords?: string; // Palabras clave
  question?: string; // Pregunta disparadora
  imageUrl?: string; // Imagen asociada (data URL)
}
export interface ConceptAnswer {
  answer: string;
  reinforcement?: boolean; // "Reforzar" desde Conquistados (vez practicada después del nivel asignado)
  date: string; // YYYY-MM-DD
  level: 1 | 2;
  intervalIdx: number;
}

// ============ BOOK READING TRACKER TABLES ============

export const booksLibrary = pgTable("books_library", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  author: text("author").notNull().default(""),
  totalPages: integer("total_pages").notNull(),
  mode: text("mode").notNull().$type<"pages" | "chapters">().default("pages"),
  goalDays: jsonb("goal_days").notNull().$type<number[]>().default([0, 1, 2, 3, 4, 5]),
  // Área o quest unido: cada avance registrado crea ahí un nodo SideQuest "Leí X en [libro]" (uno u otro, nunca ambos).
  sideQuestAreaId: varchar("side_quest_area_id").references(() => areas.id, { onDelete: "set null" }),
  sideQuestProjectId: varchar("side_quest_project_id").references(() => projects.id, { onDelete: "set null" }),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const bookReadingSessions = pgTable("book_reading_sessions", {
  id: varchar("id").primaryKey(),
  bookId: varchar("book_id").notNull().references(() => booksLibrary.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  page: integer("page").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Biblioteca: wishlist / catálogo de libros con estado de lectura
export const bookWishlist = pgTable("book_wishlist", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  author: text("author").notNull().default(""),
  status: text("status").notNull().$type<"leido" | "no_leido" | "en_proceso">().default("no_leido"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============ FINANCIAL GOALS TRACKER TABLES ============

// Un instrumento/broker donde está puesto el ahorro de una meta (ej: "Plazo fijo" en "IOL").
export interface FinancialGoalHolding {
  id: string;
  instrument: string;
  broker: string;
  amount: number;
}

// Un ingreso registrado hacia un instrumento de la meta.
export interface FinancialGoalHistoryEntry {
  id: string;
  amount: number;
  date: number; // epoch ms
  note?: string;
  inst?: string;
  holdingId?: string;
}

// Aporte periódico configurable: cuándo se habilita volver a registrar un ingreso de flujo.
export interface FinancialGoalFlow {
  amount: number;
  unit: "mes" | "semana" | "dia" | "rango";
  every: number;
  rangeTo: number;
  anchor: number | null; // epoch ms del último aporte de flujo
}

// Cuánto se ahorró en un mes puntual para esta meta, cargado a mano desde el detalle de la
// línea de tiempo mensual. Al guardarlo, el cliente también suma ese monto al instrumento
// elegido para el mes (y lo anota en history), así mueve el saldo de la meta.
export interface FinancialGoalMonthlyEntry {
  year: number;
  month: number; // 0-11
  amount: number;
  // Instrumento al que se sumó el monto del mes. Sin valor (cargas viejas) = primer instrumento.
  holdingId?: string;
}

export const financialGoals = pgTable("financial_goals", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  emoji: text("emoji").notNull().default("🎯"),
  color: text("color").notNull().default("#158a63"),
  target: integer("target").notNull().default(0),
  // Fecha objetivo (YYYY-MM-DD), opcional. Determina el horizonte de la meta (corto/mediano/
  // largo plazo) en la vista de Objetivos.
  targetDate: varchar("target_date"),
  holdings: jsonb("holdings").notNull().$type<FinancialGoalHolding[]>().default([]),
  history: jsonb("history").notNull().$type<FinancialGoalHistoryEntry[]>().default([]),
  flow: jsonb("flow").notNull().$type<FinancialGoalFlow>().default({ amount: 0, unit: "mes", every: 1, rangeTo: 25, anchor: null }),
  monthlyProgress: jsonb("monthly_progress").notNull().$type<FinancialGoalMonthlyEntry[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Un mes cargado dentro de una carga de presupuesto trimestral: cuánto se gastó en cada
// categoría ese mes puntual.
export interface BudgetMonthEntry {
  year: number;
  month: number; // 0-11
  fixed: number;
  variable: number;
  savings: number;
}

// Cada carga de presupuesto guarda uno o más meses (los últimos 3 al cargarlo desde el gráfico, o
// un solo mes al editarlo desde el calendario). Lo que vale para cada mes se arma juntando todas
// las cargas, y el promedio de un mes se calcula con ese mes y los 2 anteriores que estén cargados.
export const budgetQuarters = pgTable("budget_quarters", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  months: jsonb("months").notNull().$type<BudgetMonthEntry[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Un mes cargado dentro de una categoría de presupuesto libre (segundo gráfico: "Presupuesto
// por categorías"). A diferencia de budgetQuarters, cada categoría es su propio registro con
// nombre propio, para poder agregarlas de a una vía long-press en el título del gráfico. Guarda
// el historial completo mes a mes (el promedio usa la ventana de 3 meses que corresponda).
export interface BudgetCategoryMonthEntry {
  year: number;
  month: number; // 0-11
  amount: number;
}

export const budgetCategories = pgTable("budget_categories", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  months: jsonb("months").notNull().$type<BudgetCategoryMonthEntry[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Una fuente de ingresos (gráfico "Ingresos" en Metas financieras). Cada fuente es activa
// (requiere trabajo: sueldo, freelance) o pasiva (alquileres, dividendos, intereses) y guarda
// lo cobrado mes a mes como historial completo: cada mes cargado queda guardado y se reutiliza en
// el promedio de 3 meses de cualquier otro mes que lo incluya. El gráfico muestra el promedio de
// los últimos 3 meses cargados, agrupado en activos vs pasivos.
export type IncomeSourceKind = "activo" | "pasivo";

export const incomeSources = pgTable("income_sources", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull().$type<IncomeSourceKind>().default("activo"),
  months: jsonb("months").notNull().$type<BudgetCategoryMonthEntry[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Cotización del dólar registrada mes a mes, usada para mostrar el equivalente en USD de
// cualquier monto en pesos dentro de Metas financieras. Un registro por (usuario, año, mes);
// el cliente hace upsert (PATCH si ya existe ese mes, POST si no).
export const dollarRates = pgTable("dollar_rates", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  month: integer("month").notNull(), // 0-11
  rate: integer("rate").notNull(), // promedio de los precios anotados
  prices: jsonb("prices").notNull().$type<number[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Estrategias de ahorro planteadas como misiones (ej: "Llevar tu comida") que se tildan
// cuando se cumplen.
export const savingMissions = pgTable("saving_missions", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  emoji: text("emoji").notNull().default("🎯"),
  // Cuánta plata se ahorra al cumplir la misión, en dólares como el resto del modal de finanzas.
  amount: doublePrecision("amount").notNull().default(0),
  done: boolean("done").notNull().default(false),
  // Cuándo se tildó; define en qué mes cuenta la misión (null si está pendiente).
  completedAt: timestamp("completed_at"),
  // Repetible: al cumplirla se crea una copia pendiente con el mismo seriesId (null = la serie es su propio id).
  repeatable: boolean("repeatable").notNull().default(false),
  seriesId: varchar("series_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Ingresos personales (sueldo, freelance, etc.), independientes de las metas de ahorro.
// El monto se guarda en dólares, como el resto del modal de finanzas.
export const personalIncomes = pgTable("personal_incomes", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  amount: doublePrecision("amount").notNull().default(0),
  date: varchar("date").notNull(), // YYYY-MM-DD
  note: text("note"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============ REWIRING TRACKER TABLES ============

export const rewiringTrackers = pgTable("rewiring_trackers", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  count: integer("count").notNull().default(0),
  // Target level chosen at creation (number of levels to reach, null = DEFAULT_TARGET_LEVEL
  // on the client). Total actions to complete = targetLevel * actions-per-level (3, or 1 per
  // day when timesPerDay is set).
  targetLevel: integer("target_level"),
  // Null/absent = classic mode (unlimited actions/day, 3 actions per level). A number >= 1 =
  // "veces por día" mode: that many reps required each day, 1 level gained per full day.
  timesPerDay: integer("times_per_day"),
  // Minutos estimados que dura cada rewiring/repetición. Puramente informativo: se muestra en
  // el tracker y su detalle, no altera el progreso ni dispara timers. Null = sin estimación.
  minutesPerRep: integer("minutes_per_rep"),
  areaId: varchar("area_id").references(() => areas.id, { onDelete: "set null" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "set null" }),
  skillId: varchar("skill_id").references(() => globalSkills.id, { onDelete: "set null" }),
  skillIds: jsonb("skill_ids").notNull().$type<string[]>().default([]),
  bodyLinks: jsonb("body_links").notNull().$type<BodyLink[]>().default([]), // Link a componentes corporales para crecimiento de fuerza/flex
  // Solo para rewirings "veces por día": al completar la cuota de repeticiones de un día, el
  // hábito linkeado queda confirmado hoy y corre su flujo normal (award-xp + crecimiento de
  // cuerpo). Null = sin hábito linkeado.
  habitId: varchar("habit_id").references(() => habits.id, { onDelete: "set null" }),
  startDate: timestamp("start_date").notNull().defaultNow(),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const rewiringTrackerRecords = pgTable("rewiring_tracker_records", {
  id: varchar("id").primaryKey(),
  trackerId: varchar("tracker_id").notNull().references(() => rewiringTrackers.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  timestamp: timestamp("timestamp").notNull().defaultNow(),
  // Local calendar day (YYYY-MM-DD) the client considered this record to belong to, same
  // convention as habit_records/today_task_slots — decided client-side to avoid server/user
  // timezone drift. Nullable: older records predate this column.
  date: varchar("date"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ============ MEAL TRACKER (Mi Día) ============
// Registro diario del "plato saludable": una fila por (usuario, día) con el estado de las 4
// comidas (desayuno/almuerzo/merienda/cena) y sus categorías/ítems tildados. id determinístico
// `${userId}:${date}` para permitir upsert directo, igual que body_progress.
export const mealTrackerDays = pgTable("meal_tracker_days", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  // { [mealId]: { [categoryKey]: { [itemName]: boolean } } }
  meals: jsonb("meals").notNull().$type<Record<string, Record<string, Record<string, boolean>>>>().default({}),
  // Comidas para las que ya se mostró el pop-up de "¡Registraste tu X!" este día.
  regCelebrated: jsonb("reg_celebrated").notNull().$type<Record<string, boolean>>().default({}),
  // Si ya se mostró el resumen de "día completo" (los 4 grupos) este día.
  celebrated: boolean("celebrated").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Opciones propias agregadas por el usuario a una categoría ("+ Agregar"); persisten para
// siempre y se ofrecen junto a las opciones base de esa categoría/tipo de comida.
export const mealTrackerCustomOptions = pgTable("meal_tracker_custom_options", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mealKind: text("meal_kind").$type<"main" | "light">().notNull(),
  categoryKey: text("category_key").notNull(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Platos combinados que el usuario arma para desayuno/merienda: un nombre y los ítems que lo
// componen (proteína, carbohidrato, …). Confirmar el plato tilda todos sus componentes de una;
// des-confirmarlo los destilda. Persisten para siempre, como las opciones propias.
export const mealTrackerDishes = pgTable("meal_tracker_dishes", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mealKind: text("meal_kind").$type<"main" | "light">().notNull(),
  name: text("name").notNull(),
  // [{ categoryKey: "proteina", item: "Huevo" }, { categoryKey: "carbos", item: "Pan" }]
  components: jsonb("components").notNull().$type<{ categoryKey: string; item: string }[]>().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Racha de días completos (los 4 grupos), un renglón por usuario. Se actualiza por evento
// (cuando un día pasa a estar completo), no se recalcula de cero desde el historial.
export const mealTrackerMeta = pgTable("meal_tracker_meta", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  streak: integer("streak").notNull().default(0),
  lastCompleteDate: varchar("last_complete_date"), // YYYY-MM-DD, null si nunca se completó un día
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============ BODY PROGRESS (Fuerza/Flexibilidad) ============
// id determinístico `${userId}:${zone}:${dimension}` — una fila por combinación, permite
// upsert directo (buscar por id) sin índice único compuesto aparte.
export const bodyProgress = pgTable("body_progress", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  zone: text("zone").$type<"brazos" | "abdomen" | "piernas" | "mente">().notNull(),
  dimension: text("dimension").$type<"fuerza" | "flex">().notNull(),
  lvl: integer("lvl").notNull().default(1),
  val: integer("val").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export const insertBodyProgressSchema = createInsertSchema(bodyProgress).omit({ updatedAt: true });
export type InsertBodyProgress = z.infer<typeof insertBodyProgressSchema>;
export type BodyProgressRow = typeof bodyProgress.$inferSelect;

// Asigna una tarea de "Hoy" (hábito, nodo planeado o práctica de repetición espaciada) a una
// franja horaria del día, o la marca "hidden" para que deje de aparecer en tareas de hoy
// (mantener presionada una tarea no hecha). id determinístico
// `${userId}:${date}:${taskType}:${taskId}` para permitir upsert directo (una fila por tarea
// por día), igual que body_progress.
export const todayTaskSlots = pgTable("today_task_slots", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  taskType: text("task_type").$type<"habit" | "node" | "practice" | "manual" | "rewiring">().notNull(),
  taskId: varchar("task_id").notNull(),
  // "added": hábito NO programado para ese día que se agregó a mano a tareas de hoy (mantener
  // presionado el fondo / el título de una franja), sin franja propia.
  slot: text("slot").$type<"morning" | "midday" | "afternoon" | "night" | "hidden" | "added">().notNull(),
  // Orden dentro de su (date, slot): más chico va primero. Se asigna automáticamente al
  // final de la franja al asignar/mover una tarea, y se puede reordenar de a pares
  // (intercambia con el vecino) sin agregar ningún elemento visual nuevo.
  sortOrder: integer("sort_order").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export const insertTodayTaskSlotSchema = createInsertSchema(todayTaskSlots).omit({ id: true, updatedAt: true }).extend({
  taskType: z.enum(["habit", "node", "practice", "manual", "rewiring"]),
  slot: z.enum(["morning", "midday", "afternoon", "night", "hidden", "added"]),
  sortOrder: z.number().optional().default(0),
});
export type InsertTodayTaskSlot = z.infer<typeof insertTodayTaskSlotSchema>;
export type TodayTaskSlot = typeof todayTaskSlots.$inferSelect;

// Prioridades del día ("no negociables"): hasta 3 tareas de "Tareas de hoy" destacadas con la
// estrellita. Una fila por (usuario, día), id determinístico `${userId}:${date}` para permitir
// upsert directo, igual que meal_tracker_days. taskKeys usa el mismo formato que el front para
// identificar una tarea: `${taskType}:${taskId}` (p.ej. "habit:abc", "manual:xyz").
export const todayPriorities = pgTable("today_priorities", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  taskKeys: jsonb("task_keys").notNull().$type<string[]>().default([]),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export type TodayPriorities = typeof todayPriorities.$inferSelect;

// "¿En qué estoy trabajando para mejorar hoy?" (debajo de la barra de "Tareas de hoy"): una
// respuesta por (usuario, día), id determinístico `${userId}:${date}` para upsert directo, igual
// que today_priorities. Cada día tiene la suya; el calendario muestra la de cada día.
export const todayImprovementFocus = pgTable("today_improvement_focus", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  text: text("text").notNull().default(""),
  // "¿En qué voy a equivocarme hoy?" — la otra pregunta de la misma sección, una opción por línea.
  mistakeText: text("mistake_text").notNull().default(""),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export type TodayImprovementFocus = typeof todayImprovementFocus.$inferSelect;

// Contador de arranque de una tarea de "Tareas de hoy" (botón ▶ al lado de "X min", ver
// client/src/lib/task-timers.ts). Una fila por (usuario, día, tarea), id determinístico
// `${userId}:${date}:${taskKey}` para upsert directo. taskKey: `${taskType}:${taskId}` como en
// todayPriorities ("step:<id>" para un sub-paso). Corriendo: since (ms epoch) + elapsedMs (lo
// acumulado antes de la última vez que se le dio ▶); en pausa: elapsedMs es el total.
// starterMs: el tiempo de arranque con el que se empezó a contar.
export const taskTimers = pgTable("task_timers", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  taskKey: varchar("task_key").notNull(),
  status: text("status").$type<"running" | "paused">().notNull(),
  since: bigint("since", { mode: "number" }),
  elapsedMs: bigint("elapsed_ms", { mode: "number" }).notNull().default(0),
  starterMs: bigint("starter_ms", { mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export type TaskTimerRow = typeof taskTimers.$inferSelect;

// Sub-pasos de una tarea de "Tareas de hoy" que no es un nodo (tarea/evento manual, hábito,
// práctica, rewiring): un checklist propio de ese día, que se muestra adentro de la tarea y se
// confirma en orden. Son del día: un hábito no arrastra sus sub-pasos al día siguiente.
export const todayTaskSubsteps = pgTable("today_task_substeps", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  taskType: text("task_type").$type<"habit" | "practice" | "manual" | "rewiring">().notNull(),
  taskId: varchar("task_id").notNull(),
  title: text("title").notNull(),
  done: integer("done").$type<0 | 1>().notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
  minutes: integer("minutes"), // Tiempo estimado asignado desde "Tareas de hoy" (se muestra como "· Xmin")
  // 1 = minutes puesto a mano; 0 = vino del reparto automático del tiempo de la tarea padre.
  minutesManual: integer("minutes_manual").$type<0 | 1>().notNull().default(0),
  deadline: varchar("deadline"), // Hora límite ("HH:MM") con la que se calcularon los minutos
  startTime: varchar("start_time"), // Hora ("HH:MM") a la que empieza: al llegar pasa a ser el sub-paso de "Ahora"
  // Franja propia del sub-paso ("morning" | "midday" | "afternoon" | "night"), cuando se hace en
  // otra franja que su tarea: ahí aparece en una fila de continuación. null = con su tarea.
  slot: varchar("slot"),
  // Sub-paso permanente de un hábito (habitSubsteps) del que salió esta copia del día. Editar o
  // borrar la copia también edita/borra la plantilla.
  templateId: varchar("template_id"),
  // 1 = copia de una plantilla borrada solo ese día: no se muestra, pero queda para que la
  // sincronización no la vuelva a crear. La plantilla sigue apareciendo los otros días.
  removed: integer("removed").$type<0 | 1>().notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type TodayTaskSubstep = typeof todayTaskSubsteps.$inferSelect;

// Sub-pasos permanentes de un hábito: una plantilla que se copia (sin confirmar) a los sub-pasos
// del día cada día que el hábito aparece en "Tareas de hoy" (ver /api/today-task-substeps/sync).
export const habitSubsteps = pgTable("habit_substeps", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  habitId: varchar("habit_id").notNull(),
  title: text("title").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  minutes: integer("minutes"),
  minutesManual: integer("minutes_manual").$type<0 | 1>().notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type HabitSubstep = typeof habitSubsteps.$inferSelect;

// Tarea manual agregada a mano en "Tareas de hoy" (mantener presionado el fondo). Vive fuera
// del árbol de habilidades/hábitos/repetición espaciada. Puede ser "task" o "event" (elegido al
// crearla) y, a diferencia de antes, sí se muestra en el calendario de actividades — incluida
// la previsualización de días futuros. Se puede tildar directamente acá.
export const manualTodayTasks = pgTable("manual_today_tasks", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: varchar("date").notNull(), // YYYY-MM-DD format
  title: text("title").notNull(),
  kind: text("kind").$type<"task" | "event">().notNull().default("task"),
  done: integer("done").$type<0 | 1>().notNull().default(0),
  minutes: integer("minutes"), // Tiempo estimado asignado desde "Tareas de hoy" (se muestra como "· Xmin")
  deadline: varchar("deadline"), // Hora límite ("HH:MM") con la que se calcularon los minutos
  startTime: varchar("start_time"), // Hora ("HH:MM") a la que empieza: al llegar pasa a ser la tarea de "Ahora"
  // Evento asociado a un área/quest: el día del evento se crea un nodo con su nombre en el
  // lugar del nodo desbloqueado de ese árbol (linkedSkillId queda apuntando a ese nodo), y
  // confirmar el evento confirma el nodo.
  linkedKind: text("linked_kind").$type<"area" | "project">(),
  linkedParentId: varchar("linked_parent_id"),
  linkedSkillId: varchar("linked_skill_id"),
  // Tarea creada desde una actividad (todayActivities): al confirmarla suma `xp` a cada skill
  // global de xpSkillIds (copia de la actividad al crearla). xpAwarded = ya se sumó (desconfirmarla
  // lo resta y vuelve a 0), así confirmar dos veces no suma dos veces.
  xp: integer("xp"),
  xpSkillIds: jsonb("xp_skill_ids").notNull().$type<string[]>().default([]),
  xpAwarded: integer("xp_awarded").$type<0 | 1>().notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
// Actividades: tareas ya armadas (título + XP + skills globales) que se agregan desde el
// acordeón "Actividades" del formulario de nueva tarea de "Tareas de hoy".
export const todayActivities = pgTable("today_activities", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  xp: integer("xp").notNull().default(0),
  skillIds: jsonb("skill_ids").notNull().$type<string[]>().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export type TodayActivity = typeof todayActivities.$inferSelect;
export const insertManualTodayTaskSchema = createInsertSchema(manualTodayTasks).omit({ id: true, createdAt: true }).extend({
  kind: z.enum(["task", "event"]).optional().default("task"),
  done: z.union([z.literal(0), z.literal(1)]).optional().default(0),
  linkedKind: z.enum(["area", "project"]).nullable().optional(),
  xpSkillIds: z.array(z.string()).optional(),
  xpAwarded: z.union([z.literal(0), z.literal(1)]).optional(),
});
export type InsertManualTodayTask = z.infer<typeof insertManualTodayTaskSchema>;
export type ManualTodayTask = typeof manualTodayTasks.$inferSelect;

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true });
export const insertSessionSchema = createInsertSchema(sessions).omit({ id: true });
export const insertAreaSchema = createInsertSchema(areas);
export const insertSkillSchema = createInsertSchema(skills).omit({ id: true });
export const insertProjectSchema = createInsertSchema(projects);
export const insertJournalCharacterSchema = createInsertSchema(journalCharacters).omit({ id: true });
export const insertJournalPlaceSchema = createInsertSchema(journalPlaces).omit({ id: true });
export const insertJournalShadowSchema = createInsertSchema(journalShadows).omit({ id: true });
export const insertJournalShadowPageSchema = createInsertSchema(journalShadowPages).omit({ id: true, createdAt: true });
export const insertProfileValueSchema = createInsertSchema(profileValues).omit({ id: true });
export const insertProfileLikeSchema = createInsertSchema(profileLikes).omit({ id: true });
export const insertProfileExperienceSchema = createInsertSchema(profileExperiences).omit({ id: true });
export const insertProfileContributionSchema = createInsertSchema(profileContributions).omit({ id: true });
// skillId es opcional: el modal de feedback de una tarea suelta de "Tareas de hoy" (sin nodo)
// también carga pensamientos/aprendizajes/herramientas.
export const insertJournalLearningSchema = createInsertSchema(journalLearnings).omit({ id: true }).extend({
  skillId: z.string().min(1).nullable().optional(),
});
export const insertJournalStrategySchema = createInsertSchema(journalStrategies).omit({ id: true }).extend({
  skillId: z.string().min(1).nullable().optional(),
  label: z.enum(STRATEGY_LABELS).optional(),
});
export const insertJournalDiscoverySchema = createInsertSchema(journalDiscoveries).omit({ id: true }).extend({
  skillId: z.string().min(1).nullable().optional(),
});
export const insertJournalStruggleSchema = createInsertSchema(journalStruggles).omit({ id: true, history: true, createdAt: true, status: true }).extend({
  level: z.number().int().min(0).max(5).optional(),
});
export const insertJournalQuestionSchema =createInsertSchema(journalQuestions).omit({ id: true }).extend({
  skillId: z.string().min(1).nullable().optional(),
});
export const insertJournalToolSchema = createInsertSchema(journalTools).omit({ id: true }).extend({
  skillId: z.string().min(1).nullable().optional(),
});
export const insertJournalThoughtSchema = createInsertSchema(journalThoughts).omit({ id: true }).extend({
  skillId: z.string().min(1).nullable().optional(),
});

export const insertUserSkillsProgressSchema = createInsertSchema(userSkillsProgress).omit({ id: true, createdAt: true, updatedAt: true, userId: true });
export const insertGlobalSkillSchema = createInsertSchema(globalSkills)
  .omit({ id: true, createdAt: true, updatedAt: true })
  .extend({
    shape: z.enum(["diamond_classic", "diamond_ornate", "medallion", "insignia"]).optional(),
    material: z.enum(["iron", "steel", "silver", "aged_gold", "stone", "leather", "custom"]).optional(),
    rarity: z.enum(["common", "uncommon", "rare", "epic", "legendary"]).optional(),
    glow: z.union([z.literal(0), z.literal(1)]).nullable().optional(),
    nodeSize: z.enum(["small", "normal", "large"]).optional(),
  });

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type InsertSession = z.infer<typeof insertSessionSchema>;
export type Session = typeof sessions.$inferSelect;
export type InsertArea = z.infer<typeof insertAreaSchema>;
export type Area = typeof areas.$inferSelect;
export type InsertSkill = z.infer<typeof insertSkillSchema>;
export type Skill = typeof skills.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Project = typeof projects.$inferSelect;
export type InsertJournalCharacter = z.infer<typeof insertJournalCharacterSchema>;
export type JournalCharacter = typeof journalCharacters.$inferSelect;
export type InsertJournalPlace = z.infer<typeof insertJournalPlaceSchema>;
export type JournalPlace = typeof journalPlaces.$inferSelect;
export type InsertJournalShadow = z.infer<typeof insertJournalShadowSchema>;
export type InsertJournalShadowPage = z.infer<typeof insertJournalShadowPageSchema>;
export type JournalShadow = typeof journalShadows.$inferSelect;
export type JournalShadowPage = typeof journalShadowPages.$inferSelect;
export type InsertProfileValue = z.infer<typeof insertProfileValueSchema>;
export type ProfileValue = typeof profileValues.$inferSelect;
export type InsertProfileLike = z.infer<typeof insertProfileLikeSchema>;
export type ProfileLike = typeof profileLikes.$inferSelect;
export type InsertProfileExperience = z.infer<typeof insertProfileExperienceSchema>;
export type ProfileExperience = typeof profileExperiences.$inferSelect;
export type InsertProfileContribution = z.infer<typeof insertProfileContributionSchema>;
export type ProfileContribution = typeof profileContributions.$inferSelect;
export const insertSourceDescriptionSchema = createInsertSchema(sourceDescriptions).omit({ id: true });
export const insertSourceGrowthSchema = createInsertSchema(sourceGrowth).omit({ id: true });
export const insertSourceObjectiveSchema = createInsertSchema(sourceObjectives).omit({ id: true });
export const insertSourceBeliefSchema = createInsertSchema(sourceBeliefs).omit({ id: true });
export const insertSourceVisionSchema = createInsertSchema(sourceVision).omit({ id: true });
export const insertSourcePowersSchema = createInsertSchema(sourcePowers).omit({ id: true });
export const insertSourceBugSchema = createInsertSchema(sourceBugs)
  .omit({ id: true, createdAt: true, updatedAt: true })
  .extend({
    status: z.enum(["identificado", "debugueando", "debugueado"]).optional(),
    categoria: z.enum(["", "ups", "stretch", "alto-riesgo", "aha"]).optional(),
    barMode: z.enum(["victorias", "ved", "ninguna"]).optional(),
    manualDebugueado: z.union([z.literal(0), z.literal(1)]).optional(),
    reflexiones: z.array(z.object({ id: z.string(), texto: z.string(), fecha: z.string() })).optional(),
  });
export const insertSourceBugRecordSchema = createInsertSchema(sourceBugRecords)
  .omit({ id: true, createdAt: true })
  .extend({
    resultado: z.enum(["victoria", "empate", "derrota"]).optional(),
    skillIds: z.array(z.string()).optional().default([]),
    disparador: z.string().optional().default(""),
    estrategia: z.string().optional().default(""),
    reflexion: z.string().optional().default(""),
    aprendizaje: z.string().optional().default(""),
    nodeErrorRecordId: z.string().optional().nullable(),
  });
export type InsertSourceDescription = z.infer<typeof insertSourceDescriptionSchema>;
export type SourceDescription = typeof sourceDescriptions.$inferSelect;
export type InsertSourceGrowth = z.infer<typeof insertSourceGrowthSchema>;
export type SourceGrowth = typeof sourceGrowth.$inferSelect;
export type InsertSourceObjective = z.infer<typeof insertSourceObjectiveSchema>;
export type SourceObjective = typeof sourceObjectives.$inferSelect;
export type InsertSourceBelief = z.infer<typeof insertSourceBeliefSchema>;
export type SourceBelief = typeof sourceBeliefs.$inferSelect;
export type InsertSourceVision = z.infer<typeof insertSourceVisionSchema>;
export type SourceVision = typeof sourceVision.$inferSelect;
export type InsertSourcePowers = z.infer<typeof insertSourcePowersSchema>;
export type SourcePowers = typeof sourcePowers.$inferSelect;
export type InsertSourceBug = z.infer<typeof insertSourceBugSchema>;
export type SourceBug = typeof sourceBugs.$inferSelect;
export type InsertSourceBugRecord = z.infer<typeof insertSourceBugRecordSchema>;
export type SourceBugRecord = typeof sourceBugRecords.$inferSelect;
export const insertNodeErrorSchema = createInsertSchema(nodeErrors)
  .omit({ id: true, createdAt: true, updatedAt: true })
  .extend({
    // Firmado: -50 (barra roja completa) a +50 (barra verde completa, "vencido"). Positivo = xp
    // ganado hacia superar el error; negativo = sin bloques verdes ganados y encima en contra.
    points: z.number().int().min(-50).max(50).optional().default(0),
    confirmed: z.union([z.literal(0), z.literal(1)]).optional().default(0),
    estrategias: z.array(z.string()).optional().default([]),
    disparadores: z.array(z.string()).optional().default([]),
    comoSi: z.string().optional().default(""),
    skillIds: z.array(z.string()).optional().default([]),
    bugId: z.string().optional().nullable(),
  });
export const insertNodeErrorRecordSchema = createInsertSchema(nodeErrorRecords)
  .omit({ id: true, createdAt: true })
  .extend({
    delta: z.union([z.literal(10), z.literal(-10)]),
    estrategia: z.string().optional().nullable(),
    disparador: z.string().optional().nullable(),
  });
export type InsertNodeError = z.infer<typeof insertNodeErrorSchema>;
export type NodeError = typeof nodeErrors.$inferSelect;
export type InsertNodeErrorRecord = z.infer<typeof insertNodeErrorRecordSchema>;
export type NodeErrorRecord = typeof nodeErrorRecords.$inferSelect;
export const profileMissions = pgTable("profile_missions", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const profileAboutEntries = pgTable("profile_about_entries", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const profileConcepts = pgTable("profile_concepts", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const profileLimitingBeliefs = pgTable("profile_limiting_beliefs", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
});

export const insertProfileMissionSchema = createInsertSchema(profileMissions).omit({ id: true });
export const insertProfileAboutEntrySchema = createInsertSchema(profileAboutEntries).omit({ id: true });
export const insertProfileConceptSchema = createInsertSchema(profileConcepts).omit({ id: true });
export const insertProfileLimitingBeliefSchema = createInsertSchema(profileLimitingBeliefs).omit({ id: true });

export type InsertProfileMission = z.infer<typeof insertProfileMissionSchema>;
export type ProfileMission = typeof profileMissions.$inferSelect;
export type InsertProfileAboutEntry = z.infer<typeof insertProfileAboutEntrySchema>;
export type ProfileAboutEntry = typeof profileAboutEntries.$inferSelect;
export type InsertProfileConcept = z.infer<typeof insertProfileConceptSchema>;
export type ProfileConcept = typeof profileConcepts.$inferSelect;
export type InsertProfileLimitingBelief = z.infer<typeof insertProfileLimitingBeliefSchema>;
export type ProfileLimitingBelief = typeof profileLimitingBeliefs.$inferSelect;
export type InsertJournalLearning = z.infer<typeof insertJournalLearningSchema>;
export type JournalLearning = typeof journalLearnings.$inferSelect;
export type InsertJournalStrategy = z.infer<typeof insertJournalStrategySchema>;
export type JournalStrategy = typeof journalStrategies.$inferSelect;
export type InsertJournalDiscovery = z.infer<typeof insertJournalDiscoverySchema>;
export type JournalDiscovery = typeof journalDiscoveries.$inferSelect;
export type InsertJournalStruggle = z.infer<typeof insertJournalStruggleSchema>;
export type JournalStruggle = typeof journalStruggles.$inferSelect;
export type InsertJournalQuestion = z.infer<typeof insertJournalQuestionSchema>;
export type JournalQuestion = typeof journalQuestions.$inferSelect;
export type InsertJournalTool = z.infer<typeof insertJournalToolSchema>;
export type JournalTool = typeof journalTools.$inferSelect;
export type InsertJournalThought = z.infer<typeof insertJournalThoughtSchema>;
export type JournalThought = typeof journalThoughts.$inferSelect;
export type InsertUserSkillsProgress = z.infer<typeof insertUserSkillsProgressSchema>;
export type UserSkillsProgress = typeof userSkillsProgress.$inferSelect;
export type InsertGlobalSkill = z.infer<typeof insertGlobalSkillSchema>;
export type GlobalSkill = typeof globalSkills.$inferSelect;
export const insertHabitSchema = createInsertSchema(habits).omit({ id: true, createdAt: true, updatedAt: true }).extend({
  skillIds: z.array(z.string()).optional().default([]),
  defaultTimeSlots: z.array(z.enum(["morning", "midday", "afternoon", "night"])).optional().default([]),
  repeatMode: z.enum(["weekly", "interval", "monthly"]).optional().default("weekly"),
  repeatInterval: z.number().int().min(1).max(365).optional().nullable(),
  repeatMonthDay: z.number().int().min(1).max(31).optional().nullable(),
});
export const insertHabitRecordSchema = createInsertSchema(habitRecords).omit({ id: true, createdAt: true });
export const insertSpaceRepetitionPracticeSchema = createInsertSchema(spaceRepetitionPractices).omit({ id: true, createdAt: true, updatedAt: true }).extend({
  level: z.enum(["1", "2"]).optional().default("1").transform(v => parseInt(v) as 1 | 2),
  level1CompletedDate: z.string().optional().nullable(),
  completedIntervalsL2: z.array(z.number()).optional().default([]),
  skillIds: z.array(z.string()).optional().default([]),
  repetitionType: z.enum(["practice", "concept", "context"]).optional().default("practice"),
  contextDescription: z.string().optional().default(""),
  conceptHints: z.array(z.string()).optional().default([]),
  conceptAnswers: z.array(z.object({
    answer: z.string(),
    date: z.string(),
    level: z.union([z.literal(1), z.literal(2)]),
    intervalIdx: z.number(),
    reinforcement: z.boolean().optional(),
  })).optional().default([]),
  targetLevels: z.number().int().min(1).max(100).optional().nullable(),
  conceptPoints: z.array(z.object({
    id: z.string(),
    title: z.string(),
    explanation: z.string().optional(),
    keywords: z.string().optional(),
    question: z.string().optional(),
    imageUrl: z.string().optional(),
  })).optional().default([]),
  conceptModelAnswer: z.string().optional().default(""),
  conceptLearning: z.record(z.unknown()).optional().nullable(),
  conceptAchievements: z.array(z.record(z.unknown())).optional().default([]),
});
export const insertBooksLibrarySchema = createInsertSchema(booksLibrary).omit({ id: true, createdAt: true, updatedAt: true });
export const insertBookReadingSessionSchema = createInsertSchema(bookReadingSessions).omit({ id: true, createdAt: true });
export const insertBookWishlistSchema = createInsertSchema(bookWishlist).omit({ id: true, createdAt: true, updatedAt: true }).extend({
  status: z.enum(["leido", "no_leido", "en_proceso"]).optional().default("no_leido"),
});
export type InsertHabit = z.infer<typeof insertHabitSchema>;
export type Habit = typeof habits.$inferSelect;
export type InsertHabitRecord = z.infer<typeof insertHabitRecordSchema>;
export type HabitRecord = typeof habitRecords.$inferSelect;
export type InsertSpaceRepetitionPractice = z.infer<typeof insertSpaceRepetitionPracticeSchema>;
export type SpaceRepetitionPractice = typeof spaceRepetitionPractices.$inferSelect;
export type InsertBook = z.infer<typeof insertBooksLibrarySchema>;
export type Book = typeof booksLibrary.$inferSelect;
export type InsertBookReadingSession = z.infer<typeof insertBookReadingSessionSchema>;
export type BookReadingSession = typeof bookReadingSessions.$inferSelect;
export type InsertBookWishlistItem = z.infer<typeof insertBookWishlistSchema>;
export type BookWishlistItem = typeof bookWishlist.$inferSelect;

export const insertFinancialGoalSchema = createInsertSchema(financialGoals).omit({ id: true, createdAt: true, updatedAt: true, userId: true }).extend({
  holdings: z.array(z.object({
    id: z.string(),
    instrument: z.string(),
    broker: z.string(),
    amount: z.number(),
  })).optional().default([]),
  history: z.array(z.object({
    id: z.string(),
    amount: z.number(),
    date: z.number(),
    note: z.string().optional(),
    inst: z.string().optional(),
    holdingId: z.string().optional(),
  })).optional().default([]),
  flow: z.object({
    amount: z.number(),
    unit: z.enum(["mes", "semana", "dia", "rango"]),
    every: z.number(),
    rangeTo: z.number(),
    anchor: z.number().nullable(),
  }).optional().default({ amount: 0, unit: "mes", every: 1, rangeTo: 25, anchor: null }),
  monthlyProgress: z.array(z.object({
    year: z.number(),
    month: z.number(),
    amount: z.number(),
    holdingId: z.string().optional(),
  })).optional().default([]),
});
export type InsertFinancialGoal = z.infer<typeof insertFinancialGoalSchema>;
export type FinancialGoal = typeof financialGoals.$inferSelect;

export const insertBudgetQuarterSchema = createInsertSchema(budgetQuarters).omit({ id: true, createdAt: true, userId: true }).extend({
  months: z.array(z.object({
    year: z.number(),
    month: z.number(),
    fixed: z.number(),
    variable: z.number(),
    savings: z.number(),
  })).min(1),
});
export type InsertBudgetQuarter = z.infer<typeof insertBudgetQuarterSchema>;
export type BudgetQuarter = typeof budgetQuarters.$inferSelect;

export const insertBudgetCategorySchema = createInsertSchema(budgetCategories).omit({ id: true, createdAt: true, updatedAt: true, userId: true }).extend({
  months: z.array(z.object({
    year: z.number(),
    month: z.number(),
    amount: z.number(),
  })).min(1),
});
export type InsertBudgetCategory = z.infer<typeof insertBudgetCategorySchema>;
export type BudgetCategory = typeof budgetCategories.$inferSelect;

export const insertIncomeSourceSchema = createInsertSchema(incomeSources).omit({ id: true, createdAt: true, updatedAt: true, userId: true }).extend({
  kind: z.enum(["activo", "pasivo"]),
  months: z.array(z.object({
    year: z.number(),
    month: z.number(),
    amount: z.number(),
  })).min(1),
});
export type InsertIncomeSource = z.infer<typeof insertIncomeSourceSchema>;
export type IncomeSource = typeof incomeSources.$inferSelect;

export const insertDollarRateSchema = createInsertSchema(dollarRates).omit({ id: true, createdAt: true, updatedAt: true, userId: true });
export type InsertDollarRate = z.infer<typeof insertDollarRateSchema>;
export type DollarRate = typeof dollarRates.$inferSelect;

export const insertPersonalIncomeSchema = createInsertSchema(personalIncomes).omit({ id: true, createdAt: true, updatedAt: true, userId: true });
export type InsertPersonalIncome = z.infer<typeof insertPersonalIncomeSchema>;
export type PersonalIncome = typeof personalIncomes.$inferSelect;

export const insertSavingMissionSchema = createInsertSchema(savingMissions).omit({ id: true, createdAt: true, updatedAt: true, userId: true });
export type InsertSavingMission = z.infer<typeof insertSavingMissionSchema>;
export type SavingMission = typeof savingMissions.$inferSelect;

export const insertRewiringTrackerSchema = createInsertSchema(rewiringTrackers).omit({ id: true, createdAt: true, updatedAt: true, userId: true }).extend({
  skillIds: z.array(z.string()).optional().default([]),
});
export const insertRewiringTrackerRecordSchema = createInsertSchema(rewiringTrackerRecords).omit({ id: true, createdAt: true, userId: true });
export type InsertRewiringTracker = z.infer<typeof insertRewiringTrackerSchema>;
export type RewiringTracker = typeof rewiringTrackers.$inferSelect;
export type InsertRewiringTrackerRecord = z.infer<typeof insertRewiringTrackerRecordSchema>;
export type RewiringTrackerRecord = typeof rewiringTrackerRecords.$inferSelect;

export const insertMealTrackerDaySchema = createInsertSchema(mealTrackerDays).omit({ createdAt: true, updatedAt: true });
export type InsertMealTrackerDay = z.infer<typeof insertMealTrackerDaySchema>;
export type MealTrackerDay = typeof mealTrackerDays.$inferSelect;
export const insertMealTrackerCustomOptionSchema = createInsertSchema(mealTrackerCustomOptions).omit({ id: true, createdAt: true });
export type InsertMealTrackerCustomOption = z.infer<typeof insertMealTrackerCustomOptionSchema>;
export type MealTrackerCustomOption = typeof mealTrackerCustomOptions.$inferSelect;
export const insertMealTrackerDishSchema = createInsertSchema(mealTrackerDishes).omit({ id: true, createdAt: true });
export type InsertMealTrackerDish = z.infer<typeof insertMealTrackerDishSchema>;
export type MealTrackerDish = typeof mealTrackerDishes.$inferSelect;

// ============ PREGUNTAS (Questions) ============
// Sección "?" arriba del Book Tracker. Se divide por área o quest (proyecto). Cada "problema"
// pertenece a una sola área O a un solo quest (nunca ambos) y contiene una lista de cadenas
// pregunta -> respuesta -> acción (una por eslabón). Cuando una cadena queda completa (pregunta +
// respuesta + acción) aparece el botón "Encontrado⚔️" que archiva el problema entero (foundAt)
// hacia la vista "Encontrados⚔️".
export const questionProblems = pgTable("question_problems", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  areaId: varchar("area_id").references(() => areas.id, { onDelete: "cascade" }),
  projectId: varchar("project_id").references(() => projects.id, { onDelete: "cascade" }),
  text: text("text").notNull().default(""),
  // Meta final: qué se busca realmente detrás del problema (experiencias, crecimiento o
  // contribución). Sección propia entre "Problemas" y "Preguntas".
  goal: text("goal").notNull().default(""),
  // Set cuando se aprieta "Encontrado⚔️": el problema pasa a "Encontrados⚔️". Null = activo.
  foundAt: timestamp("found_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const questionItems = pgTable("question_items", {
  id: varchar("id").primaryKey(),
  problemId: varchar("problem_id").notNull().references(() => questionProblems.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  question: text("question").notNull().default(""),
  answer: text("answer").notNull().default(""),
  action: text("action").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertQuestionProblemSchema = createInsertSchema(questionProblems).omit({ id: true, createdAt: true, updatedAt: true, userId: true, foundAt: true });
export const insertQuestionItemSchema = createInsertSchema(questionItems).omit({ id: true, createdAt: true, updatedAt: true, userId: true });
export type InsertQuestionProblem = z.infer<typeof insertQuestionProblemSchema>;
export type QuestionProblem = typeof questionProblems.$inferSelect;
export type InsertQuestionItem = z.infer<typeof insertQuestionItemSchema>;
export type QuestionItem = typeof questionItems.$inferSelect;
export type QuestionProblemWithItems = QuestionProblem & { items: QuestionItem[] };
export type MealTrackerMeta = typeof mealTrackerMeta.$inferSelect;

// ============ EVIDENCE BOARD (Diario de pistas) ============
// Todo el estado del tablero (casos, pistas, hilos, vista de cámara) vive en un único blob
// JSON por usuario -- el tablero (client/src/components/evidence-board/board.html) define su
// propia forma internamente, así que el server lo trata como opaco. Una fila por usuario
// (mismo patrón que meal_tracker_meta) permite upsert directo por userId, y es lo que hace que
// el mismo caso aparezca en cualquier dispositivo donde el usuario inicie sesión.
export const evidenceBoards = pgTable("evidence_boards", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  state: jsonb("state").notNull().$type<Record<string, any>>(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export type EvidenceBoardRow = typeof evidenceBoards.$inferSelect;

// ============ OBJETIVOS (corto / mediano / largo plazo) ============
// El primer objetivo de corto plazo no se guarda: es el nombre del nivel actual del área/proyecto
// activo. Persisten los demás objetivos de corto, mediano y largo plazo, una fila por área/proyecto de cada usuario
// (id = `${userId}:${sourceType}:${sourceId}`, mismo patrón que meal_tracker_days).
export interface LifeGoalMilestone {
  id: string;
  text: string;
}

export interface LifeGoalItem {
  id: string;
  text: string;
  targetDate?: string; // YYYY-MM-DD
  // Hitos en orden; se muestran como estrellas sobre la flecha hoy → fecha objetivo.
  milestones?: LifeGoalMilestone[];
  // Cuántos hitos (desde el primero) están cumplidos.
  milestonesDone?: number;
}

// Objetivo tildado: sale de la lista de pendientes y se muestra en la tab "Objetivos" del Journal.
export interface CompletedLifeGoal {
  id: string;
  text: string;
  horizon: "short" | "medium" | "long";
  completedAt: string; // ISO
  // Copia del objetivo tal como estaba (fecha, hitos) para poder recuperarlo. No existe en los
  // completados del nivel actual ni en los guardados antes de este campo.
  item?: LifeGoalItem;
}

export const lifeGoals = pgTable("life_goals", {
  id: varchar("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sourceType: varchar("source_type").notNull(), // "area" | "project"
  sourceId: varchar("source_id").notNull(),
  shortTerm: jsonb("short_term").notNull().$type<LifeGoalItem[]>().default([]),
  mediumTerm: jsonb("medium_term").notNull().$type<LifeGoalItem[]>().default([]),
  longTerm: jsonb("long_term").notNull().$type<LifeGoalItem[]>().default([]),
  completed: jsonb("completed").notNull().$type<CompletedLifeGoal[]>().default([]),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export type LifeGoalsRow = typeof lifeGoals.$inferSelect;
