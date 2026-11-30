-- "Me cuesta" del Journal: título + descripción, cuánto cuesta (0-5), un estado que sale del
-- nivel (0 no-me-cuesta / 1-2 no-me-cuesta-tanto / 3-4 me-cuesta-aun / 5 me-cuesta-mucho) y el
-- historial de cambios de nivel y estado. Con "no-me-cuesta" pasa a "Me dejaron de costar".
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
