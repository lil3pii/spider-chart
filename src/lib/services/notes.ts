import type { Paginated } from "@/contracts/common";
import type { Note, noteSchema } from "@/contracts/account";
import type { FieldNote as NoteRow } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http/errors";
import { dateOnly, toLocalDateString } from "@/lib/time";
import { assertFieldOwned } from "./entries";

function toNoteDto(row: NoteRow): Note {
  return { id: row.id, fieldId: row.fieldId, localDate: toLocalDateString(row.localDate), body: row.body, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export async function listNotes(userId: string, fieldId: string, query: { page: number; limit: number }): Promise<Paginated<typeof noteSchema>> {
  await assertFieldOwned(userId, fieldId);
  const where = { userId, fieldId };
  const [rows, total] = await Promise.all([
    getDb().fieldNote.findMany({ where, orderBy: [{ localDate: "desc" }, { createdAt: "desc" }], skip: (query.page - 1) * query.limit, take: query.limit }),
    getDb().fieldNote.count({ where }),
  ]);
  return { items: rows.map(toNoteDto), total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) };
}

export async function createNote(userId: string, fieldId: string, input: { localDate: string; body: string }): Promise<Note> {
  await assertFieldOwned(userId, fieldId);
  const row = await getDb().fieldNote.create({ data: { userId, fieldId, localDate: dateOnly(input.localDate), body: input.body } });
  return toNoteDto(row);
}

async function requireNote(userId: string, id: string) {
  const row = await getDb().fieldNote.findFirst({ where: { id, userId } });
  if (!row) throw new HttpError("not-found", "Note not found");
  return row;
}

export async function updateNote(userId: string, id: string, input: { localDate?: string | undefined; body?: string | undefined }): Promise<Note> {
  await requireNote(userId, id);
  const row = await getDb().fieldNote.update({
    where: { id },
    data: { ...(input.body !== undefined ? { body: input.body } : {}), ...(input.localDate !== undefined ? { localDate: dateOnly(input.localDate) } : {}) },
  });
  return toNoteDto(row);
}

export async function deleteNote(userId: string, id: string): Promise<void> {
  await requireNote(userId, id);
  await getDb().fieldNote.delete({ where: { id } });
}
