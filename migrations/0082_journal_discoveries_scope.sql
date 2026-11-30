-- Descubrimiento del Journal asignado a mano a un área/quest (al editarlo). Si tiene una, manda
-- sobre la que sale de su nodo de origen (igual que journal_strategies, ver 0076).
ALTER TABLE "journal_discoveries" ADD COLUMN IF NOT EXISTS "area_id" varchar;
ALTER TABLE "journal_discoveries" ADD COLUMN IF NOT EXISTS "project_id" varchar;
