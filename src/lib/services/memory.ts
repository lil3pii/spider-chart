// Memory items (Master Prompt section 11). Items the model only suggests stay `pending` and never reach a prompt until
// the user confirms them. Everything is per user and independent of the provider and key in use.
import type { Paginated } from "@/contracts/common";
import type { MemoryItem, memoryItemSchema } from "@/contracts/chat";
import type { MemoryItem as MemoryRow, Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http/errors";

export const MAX_MEMORY_ITEMS = 200;

export function toMemoryDto(row: MemoryRow): MemoryItem {
  return { id: row.id, category: row.category, content: row.content, source: row.source, status: row.status, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

async function requireItem(userId: string, id: string): Promise<MemoryRow> {
  const row = await getDb().memoryItem.findFirst({ where: { id, userId } });
  if (!row) throw new HttpError("not-found", "Memory item not found");
  return row;
}

export async function listMemory(
  userId: string,
  query: { page: number; limit: number; status?: MemoryRow["status"] | undefined; category?: MemoryRow["category"] | undefined },
): Promise<Paginated<typeof memoryItemSchema>> {
  const where = { userId, ...(query.status ? { status: query.status } : {}), ...(query.category ? { category: query.category } : {}) };
  const [rows, total] = await Promise.all([
    getDb().memoryItem.findMany({ where, orderBy: [{ status: "asc" }, { updatedAt: "desc" }], skip: (query.page - 1) * query.limit, take: query.limit }),
    getDb().memoryItem.count({ where }),
  ]);
  return { items: rows.map(toMemoryDto), total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) };
}

/** What the user writes is a stated fact, confirmed at once. */
export async function createMemory(userId: string, input: { category: MemoryRow["category"]; content: string }): Promise<MemoryItem> {
  if ((await getDb().memoryItem.count({ where: { userId } })) >= MAX_MEMORY_ITEMS) throw new HttpError("conflict", `At most ${MAX_MEMORY_ITEMS} memory items are allowed`);
  const row = await getDb().memoryItem.create({ data: { userId, category: input.category, content: input.content, source: "user_stated", status: "confirmed" } });
  return toMemoryDto(row);
}

export async function updateMemory(userId: string, id: string, input: { content?: string | undefined; status?: "confirmed" | undefined }): Promise<MemoryItem> {
  const current = await requireItem(userId, id);
  const accepting = input.status === "confirmed" && current.status === "pending";
  // Typed explicitly: spreading `{ status: "confirmed" }` would widen the literal to string.
  const data: Prisma.MemoryItemUpdateInput = {};
  if (input.content !== undefined) data.content = input.content;
  if (input.status === "confirmed") data.status = "confirmed";
  // A suggestion the user accepted (or edited and accepted) is the user's confirmed fact.
  if (accepting) data.source = "user_confirmed";
  const row = await getDb().memoryItem.update({ where: { id }, data });
  return toMemoryDto(row);
}

export async function deleteMemory(userId: string, id: string): Promise<void> {
  await requireItem(userId, id);
  await getDb().memoryItem.delete({ where: { id } });
}
