-- Nombre de cada cumbre (por nivel), elegido al marcar el nivel como cumbre.
ALTER TABLE "areas" ADD COLUMN IF NOT EXISTS "milestone_titles" jsonb DEFAULT '{}'::jsonb;
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "milestone_titles" jsonb DEFAULT '{}'::jsonb;
