import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set. Did you forget to provision a database?");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

// Si la base corta una conexión inactiva (pasa seguido con bases en la nube), el pool la descarta
// y abre otra en la próxima consulta. Sin este manejador, el error tira abajo todo el servidor.
pool.on("error", (err) => {
  console.error("[db] Conexión inactiva cerrada por la base:", err.message);
});

export const db = drizzle(pool, { schema });

// Export pool for raw SQL queries
export { pool };
