import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { storage } from "./storage";
import { db } from "./db";
import { sql } from "drizzle-orm";
import path from "path";
import * as fs from "fs/promises";
import { runOldDataMigration } from "./migrate-old-data";

const app = express();
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    limit: "5mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ limit: "5mb", extended: false }));

// Serve static files EARLY, before any other middleware — solo en producción. En development
// esto shadowaba el middleware de Vite (registrado más abajo) para CUALQUIER ruta que matcheara
// un archivo en dist/public, empezando por "/" (index.html): el navegador terminaba cargando el
// build viejo en vez del código fuente en vivo, así que ningún cambio de cliente se veía reflejado
// sin correr "npm run build" a mano antes de cada prueba.
if (process.env.NODE_ENV === "production") {
  const publicPath = path.join(process.cwd(), "dist/public");
  console.log("[server] Serving static files from:", publicPath);
  app.use(express.static(publicPath));
}

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  // Initialize database table if it doesn't exist
  try {
    console.log("Initializing database tables...");
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "user_skills_progress" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar NOT NULL,
        "skill_name" text NOT NULL,
        "current_xp" integer DEFAULT 0 NOT NULL,
        "level" integer DEFAULT 1 NOT NULL,
        "created_at" timestamp DEFAULT now() NOT NULL,
        "updated_at" timestamp DEFAULT now() NOT NULL,
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade
      );
    `);
    console.log("✓ Database tables initialized");
  } catch (error: any) {
    if (error.message?.includes("already exists")) {
      console.log("✓ Database tables already exist");
    } else {
      console.error("⚠ Database initialization warning:", error.message);
      // Don't fail startup if table already exists
    }
  }

  // Columna de objetivos de corto plazo, agregada después de crear life_goals.
  try {
    await db.execute(sql`
      ALTER TABLE "life_goals" ADD COLUMN IF NOT EXISTS "short_term" jsonb DEFAULT '[]'::jsonb NOT NULL;
    `);
  } catch (error: any) {
    console.error("⚠ life_goals.short_term migration warning:", error.message);
  }

  // Errores (ex "Rewiring / bugs"): categoría, tipo de barra, debugueado a mano, reflexiones
  // sueltas del error, y reflexión/aprendizaje de cada registro.
  try {
    await db.execute(sql`ALTER TABLE "source_bugs" ADD COLUMN IF NOT EXISTS "categoria" text DEFAULT '' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "source_bugs" ADD COLUMN IF NOT EXISTS "accion" text DEFAULT '' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "source_bugs" ADD COLUMN IF NOT EXISTS "bar_mode" text DEFAULT 'victorias' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "source_bugs" ADD COLUMN IF NOT EXISTS "manual_debugueado" integer DEFAULT 0 NOT NULL;`);
    await db.execute(sql`ALTER TABLE "source_bugs" ADD COLUMN IF NOT EXISTS "reflexiones" jsonb DEFAULT '[]'::jsonb NOT NULL;`);
    await db.execute(sql`ALTER TABLE "source_bug_records" ADD COLUMN IF NOT EXISTS "reflexion" text DEFAULT '' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "source_bug_records" ADD COLUMN IF NOT EXISTS "aprendizaje" text DEFAULT '' NOT NULL;`);
  } catch (error: any) {
    console.error("⚠ source_bugs errores migration warning:", error.message);
  }

  // Mapa de habilidades radial por usuario, para compartirlo entre dispositivos.
  try {
    await db.execute(sql`
      ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "radar_maps" jsonb;
    `);
  } catch (error: any) {
    console.error("⚠ users.radar_maps migration warning:", error.message);
  }

  // Repetición espaciada: proyecto, tipos de repetición (conceptos) y pistas/respuestas.
  // Ver migrations/0077_space_repetition_types.sql.
  try {
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "project_id" varchar REFERENCES "projects"("id") ON DELETE SET NULL;`);
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "repetition_type" text DEFAULT 'practice' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "concept_hints" jsonb DEFAULT '[]'::jsonb NOT NULL;`);
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "concept_answers" jsonb DEFAULT '[]'::jsonb NOT NULL;`);
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "context_description" text DEFAULT '' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "target_levels" integer;`);
    // Recuperación activa de conceptos (migrations/0079_concept_active_recall.sql).
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "concept_points" jsonb DEFAULT '[]'::jsonb NOT NULL;`);
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "concept_model_answer" text DEFAULT '' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "concept_learning" jsonb;`);
    // Logros durante la respuesta (migrations/0080_concept_achievements.sql).
    await db.execute(sql`ALTER TABLE "space_repetition_practices" ADD COLUMN IF NOT EXISTS "concept_achievements" jsonb DEFAULT '[]'::jsonb NOT NULL;`);
  } catch (error: any) {
    console.error("⚠ space_repetition_practices types migration warning:", error.message);
  }

  // Tiempo estimado de una tarea manual de "Tareas de hoy", agregado después de crear la tabla.
  try {
    await db.execute(sql`
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "minutes" integer;
    `);
  } catch (error: any) {
    console.error("⚠ manual_today_tasks.minutes migration warning:", error.message);
  }

  // Nodos Reflexión. Ver migrations/0070_skill_reflection.sql.
  try {
    await db.execute(sql`ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "is_reflection" integer DEFAULT 0;`);
    await db.execute(sql`ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "reflection_prompt" text DEFAULT '';`);
    await db.execute(sql`ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "reflection_entries" jsonb DEFAULT '[]'::jsonb;`);
  } catch (error: any) {
    console.error("⚠ skills.is_reflection migration warning:", error.message);
  }

  // "Estrategias" del Journal (cubo "Nuevas estrategias" del modal de feedback). Ver
  // migrations/0068_journal_strategies.sql.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "journal_strategies" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar REFERENCES "users"("id") ON DELETE CASCADE,
        "skill_id" varchar,
        "title" text NOT NULL,
        "sentence" text DEFAULT '' NOT NULL
      );
    `);
  } catch (error: any) {
    console.error("⚠ journal_strategies migration warning:", error.message);
  }

  // Etiqueta y conteo de uso de las estrategias del Journal. Ver
  // migrations/0075_journal_strategies_label.sql.
  try {
    await db.execute(sql`ALTER TABLE "journal_strategies" ADD COLUMN IF NOT EXISTS "label" text DEFAULT 'para-intentar' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "journal_strategies" ADD COLUMN IF NOT EXISTS "use_count" integer DEFAULT 0 NOT NULL;`);
    // Área/quest asignada a mano (migrations/0076_journal_strategies_scope.sql).
    await db.execute(sql`ALTER TABLE "journal_strategies" ADD COLUMN IF NOT EXISTS "area_id" varchar;`);
    await db.execute(sql`ALTER TABLE "journal_strategies" ADD COLUMN IF NOT EXISTS "project_id" varchar;`);
  } catch (error: any) {
    console.error("⚠ journal_strategies.label migration warning:", error.message);
  }

  // "Descubrimientos" del Journal (cubo "Nuevo descubrimiento" del modal de feedback). Ver
  // migrations/0074_journal_discoveries.sql.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "journal_discoveries" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar REFERENCES "users"("id") ON DELETE CASCADE,
        "skill_id" varchar,
        "title" text NOT NULL,
        "sentence" text DEFAULT '' NOT NULL
      );
    `);
    // Área/quest asignada a mano (migrations/0082_journal_discoveries_scope.sql).
    await db.execute(sql`ALTER TABLE "journal_discoveries" ADD COLUMN IF NOT EXISTS "area_id" varchar;`);
    await db.execute(sql`ALTER TABLE "journal_discoveries" ADD COLUMN IF NOT EXISTS "project_id" varchar;`);
  } catch (error: any) {
    console.error("⚠ journal_discoveries migration warning:", error.message);
  }

  // "Me cuesta" del Journal. Ver migrations/0083_journal_struggles.sql.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "journal_struggles" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar REFERENCES "users"("id") ON DELETE CASCADE,
        "title" text NOT NULL,
        "sentence" text DEFAULT '' NOT NULL,
        "level" integer DEFAULT 3 NOT NULL,
        "status" text DEFAULT 'me-cuesta-aun' NOT NULL,
        "history" jsonb DEFAULT '[]'::jsonb NOT NULL,
        "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
  } catch (error: any) {
    console.error("⚠ journal_struggles migration warning:", error.message);
  }

  // Aciertos: misma tabla que los errores (source_bugs), con kind = "acierto". Ver
  // migrations/0073_source_bugs_kind.sql.
  try {
    await db.execute(sql`
      ALTER TABLE "source_bugs" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'error' NOT NULL;
    `);
  } catch (error: any) {
    console.error("⚠ source_bugs.kind migration warning:", error.message);
  }

  // Todos los errores en el mismo lugar: une los errores de nodo con los del Journal que ya
  // existían (cada uno queda en los dos lados, vinculado por node_errors.bug_id). Idempotente.
  try {
    await storage.linkAllErrors();
  } catch (error: any) {
    console.error("⚠ error link warning:", error.message);
  }

  // "Preguntas" del Journal (cubo "Preguntas" del modal de feedback). Ver
  // migrations/0069_journal_questions.sql, 0071_journal_question_reflection_node.sql y
  // 0072_journal_question_scope.sql.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "journal_questions" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar REFERENCES "users"("id") ON DELETE CASCADE,
        "skill_id" varchar,
        "title" text NOT NULL,
        "sentence" text DEFAULT '' NOT NULL
      );
    `);
    await db.execute(sql`ALTER TABLE "journal_questions" ADD COLUMN IF NOT EXISTS "reflection_skill_id" varchar;`);
    await db.execute(sql`ALTER TABLE "journal_questions" ADD COLUMN IF NOT EXISTS "area_id" varchar;`);
    await db.execute(sql`ALTER TABLE "journal_questions" ADD COLUMN IF NOT EXISTS "project_id" varchar;`);
  } catch (error: any) {
    console.error("⚠ journal_questions migration warning:", error.message);
  }

  // "¿En qué estoy trabajando para mejorar hoy?" — una respuesta por día (ver schema).
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "today_improvement_focus" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "date" varchar NOT NULL,
        "text" text DEFAULT '' NOT NULL,
        "updated_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    // "¿En qué voy a equivocarme hoy?" (misma sección, misma fila del día).
    await db.execute(sql`ALTER TABLE "today_improvement_focus" ADD COLUMN IF NOT EXISTS "mistake_text" text DEFAULT '' NOT NULL;`);
  } catch (error: any) {
    console.error("⚠ today_improvement_focus migration warning:", error.message);
  }

  // Sub-pasos (checklist del día) de las tareas de "Tareas de hoy" que no son nodos.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "today_task_substeps" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "date" varchar NOT NULL,
        "task_type" text NOT NULL,
        "task_id" varchar NOT NULL,
        "title" text NOT NULL,
        "done" integer DEFAULT 0 NOT NULL,
        "sort_order" integer DEFAULT 0 NOT NULL,
        "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    await db.execute(sql`
      ALTER TABLE "today_task_substeps" ADD COLUMN IF NOT EXISTS "minutes" integer;
    `);
    await db.execute(sql`
      ALTER TABLE "today_task_substeps" ADD COLUMN IF NOT EXISTS "template_id" varchar;
    `);
    // Tiempo puesto a mano (1) vs. repartido automáticamente desde la tarea padre (0).
    await db.execute(sql`
      ALTER TABLE "today_task_substeps" ADD COLUMN IF NOT EXISTS "minutes_manual" integer DEFAULT 0 NOT NULL;
    `);
    await db.execute(sql`
      ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "planned_duration_manual" integer DEFAULT 0;
    `);
    // Hora límite ("HH:MM") con la que se calculó el tiempo de una tarea en "Tareas de hoy".
    await db.execute(sql`
      ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "planned_deadline" varchar;
    `);
    await db.execute(sql`
      ALTER TABLE "today_task_substeps" ADD COLUMN IF NOT EXISTS "deadline" varchar;
    `);
    await db.execute(sql`
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "deadline" varchar;
    `);
    // Hora a la que empieza una tarea de "Tareas de hoy" (pasa sola a "Ahora" al llegar).
    await db.execute(sql`
      ALTER TABLE "skills" ADD COLUMN IF NOT EXISTS "planned_start_time" varchar;
    `);
    await db.execute(sql`
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "start_time" varchar;
    `);
    await db.execute(sql`
      ALTER TABLE "today_task_substeps" ADD COLUMN IF NOT EXISTS "start_time" varchar;
    `);
    await db.execute(sql`
      ALTER TABLE "today_task_substeps" ADD COLUMN IF NOT EXISTS "slot" varchar;
    `);
    await db.execute(sql`
      ALTER TABLE "today_task_substeps" ADD COLUMN IF NOT EXISTS "removed" integer DEFAULT 0 NOT NULL;
    `);
    // Contador de arranque de las tareas de "Tareas de hoy" (ver shared/schema.ts → taskTimers).
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "task_timers" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "date" varchar NOT NULL,
        "task_key" varchar NOT NULL,
        "status" text NOT NULL,
        "since" bigint,
        "elapsed_ms" bigint DEFAULT 0 NOT NULL,
        "starter_ms" bigint DEFAULT 0 NOT NULL,
        "updated_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS "task_timers_user_date_idx" ON "task_timers" ("user_id", "date");
    `);
    // Una sola copia por sub-paso permanente y día, aunque la sincronización corra dos veces a la vez.
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS "today_task_substeps_template_day_idx"
        ON "today_task_substeps" ("user_id", "date", "template_id") WHERE "template_id" IS NOT NULL;
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "habit_substeps" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_id" varchar NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "habit_id" varchar NOT NULL,
        "title" text NOT NULL,
        "sort_order" integer DEFAULT 0 NOT NULL,
        "minutes" integer,
        "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    await db.execute(sql`
      ALTER TABLE "habit_substeps" ADD COLUMN IF NOT EXISTS "minutes_manual" integer DEFAULT 0 NOT NULL;
    `);
  } catch (error: any) {
    console.error("⚠ today_task_substeps migration warning:", error.message);
  }

  // Hábitos que se repiten cada X días o una vez por mes.
  try {
    await db.execute(sql`
      ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "repeat_mode" text DEFAULT 'weekly' NOT NULL;
      ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "repeat_interval" integer;
      ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "repeat_month_day" integer;
      ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "repeat_start_date" varchar;
    `);
  } catch (error: any) {
    console.error("⚠ habits repeat_mode migration warning:", error.message);
  }

  // Vínculo de un evento de "Tareas de hoy" con un área/quest y el nodo creado el día del evento.
  try {
    await db.execute(sql`
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "linked_kind" text;
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "linked_parent_id" varchar;
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "linked_skill_id" varchar;
    `);
  } catch (error: any) {
    console.error("⚠ manual_today_tasks node link migration warning:", error.message);
  }

  // Actividades (tareas ya armadas con XP) y el XP de las tareas manuales creadas desde ellas.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "today_activities" (
        "id" varchar PRIMARY KEY,
        "user_id" varchar NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "title" text NOT NULL,
        "xp" integer DEFAULT 0 NOT NULL,
        "skill_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
        "sort_order" integer DEFAULT 0 NOT NULL,
        "created_at" timestamp DEFAULT now() NOT NULL
      );
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "xp" integer;
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "xp_skill_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
      ALTER TABLE "manual_today_tasks" ADD COLUMN IF NOT EXISTS "xp_awarded" integer DEFAULT 0 NOT NULL;
    `);
  } catch (error: any) {
    console.error("⚠ today_activities migration warning:", error.message);
  }

  // Run data migration for old areas and skills
  // TEMPORARILY DISABLED: This migration was causing startup to hang
  // TODO: Revisit this migration and optimize it
  try {
    // await runOldDataMigration();
  } catch (error: any) {
    console.error("⚠ Data migration error:", error.message);
    // Continue startup even if migration fails
  }

  // Ensure bestiary images directory exists
  try {
    const imagesDir = path.join(process.cwd(), "uploads/bestiary-images");
    await fs.mkdir(imagesDir, { recursive: true });
    console.log("✓ Bestiary images directory ready:", imagesDir);
  } catch (error: any) {
    console.error("⚠ Error creating images directory:", error.message);
  }

  try {
    console.log("Initializing area/project XP from mastered skills...");
    await storage.initializeAreaXpFromMastered();
    console.log("✓ Area/project XP initialized");
  } catch (error: any) {
    console.error("⚠ Area/project XP initialization warning:", error.message);
  }

  await registerRoutes(httpServer, app);

  // Run one-time migration to fix locked nodes with mastered predecessors
  try {
    console.log("[startup] Running fix-locked-nodes migration...");
    const { areas: areasTable, projects: projectsTable, skills: skillsTable } = await import("@shared/schema").then(m => ({ 
      areas: m.areas,
      projects: m.projects, 
      skills: m.skills
    }));
    
    const { eq } = await import("drizzle-orm").then(m => m);
    let fixedCount = 0;

    // Process all areas
    const allAreas = await db.select().from(areasTable);
    for (const area of allAreas) {
      const areaSkills = await db.select().from(skillsTable).where(eq(skillsTable.areaId, area.id));
      
      // Group by level
      const skillsByLevel = new Map<number, typeof areaSkills>();
      for (const skill of areaSkills) {
        const lv = skill.level || 1;
        if (!skillsByLevel.has(lv)) skillsByLevel.set(lv, []);
        skillsByLevel.get(lv)!.push(skill);
      }

      // Process each level
      for (const [lvl, lvlSkills] of skillsByLevel) {
        const sortedByPosition = [...lvlSkills].sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
        if (sortedByPosition.length < 2) continue;

        const secondToLast = sortedByPosition[sortedByPosition.length - 2];
        const lastSkill = sortedByPosition[sortedByPosition.length - 1];

        if (secondToLast.status === "mastered" && lastSkill.status === "locked") {
          await db.update(skillsTable).set({ status: "available" as any }).where(eq(skillsTable.id, lastSkill.id));
          fixedCount++;
        }
      }
    }

    // Process all projects
    const allProjects = await db.select().from(projectsTable);
    for (const project of allProjects) {
      const projectSkills = await db.select().from(skillsTable).where(eq(skillsTable.projectId, project.id));
      
      const skillsByLevel = new Map<number, typeof projectSkills>();
      for (const skill of projectSkills) {
        const lv = skill.level || 1;
        if (!skillsByLevel.has(lv)) skillsByLevel.set(lv, []);
        skillsByLevel.get(lv)!.push(skill);
      }

      for (const [lvl, lvlSkills] of skillsByLevel) {
        const sortedByPosition = [...lvlSkills].sort((a, b) => (a.levelPosition || 0) - (b.levelPosition || 0));
        if (sortedByPosition.length < 2) continue;

        const secondToLast = sortedByPosition[sortedByPosition.length - 2];
        const lastSkill = sortedByPosition[sortedByPosition.length - 1];

        if (secondToLast.status === "mastered" && lastSkill.status === "locked") {
          await db.update(skillsTable).set({ status: "available" as any }).where(eq(skillsTable.id, lastSkill.id));
          fixedCount++;
        }
      }
    }

    if (fixedCount > 0) {
      console.log(`[startup] ✅ Migration completed: ${fixedCount} nodes fixed`);
    } else {
      console.log(`[startup] ✓ Migration completed: no fixes needed`);
    }
  } catch (error: any) {
    console.error("[startup] ⚠ Migration error:", error.message);
    // Continue startup even if migration fails
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 3001 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "3001", 10);
  httpServer.listen(port, "0.0.0.0", () => {
    log(`serving on port ${port}`);
  });
})();
