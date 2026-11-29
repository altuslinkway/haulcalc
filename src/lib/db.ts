import postgres from "postgres";
import type { Db } from "@/lib/learning/store";

// Server-only: one small Postgres pool per server process, shared by shared
// learning and the usage counters so they don't each hold connections.

let db: Db | null | undefined;

/** The database behind DATABASE_URL, or null when none is configured. */
export function getDb(): Db | null {
  if (db !== undefined) return db;
  if (process.env.DATABASE_URL) {
    // prepare: false keeps it working behind transaction poolers (Neon, Supabase).
    const sql = postgres(process.env.DATABASE_URL, { max: 3, prepare: false, onnotice: () => {} });
    db = { query: (text, params) => sql.unsafe(text, (params ?? []) as never[]) };
  } else {
    db = null;
  }
  return db;
}
