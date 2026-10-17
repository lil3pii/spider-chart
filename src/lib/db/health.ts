import { getDb } from "./client";

/** Returns true when `SELECT 1` succeeds. Never throws and never exposes error text. */
export async function checkDatabase(): Promise<boolean> {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
