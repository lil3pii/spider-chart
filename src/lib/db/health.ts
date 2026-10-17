// Minimal connectivity probe for Phase 1. Replaced by the Prisma client in Phase 2 (DATABASE.md).
import { Pool } from "pg";

let pool: Pool | undefined;

function getPool(): Pool | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  pool ??= new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 2000, idleTimeoutMillis: 10000 });
  return pool;
}

/** Returns true when `SELECT 1` succeeds. Never throws and never exposes error text. */
export async function checkDatabase(): Promise<boolean> {
  const active = getPool();
  if (!active) return false;
  try {
    await active.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
