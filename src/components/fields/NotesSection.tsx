"use client";
import { useState, type FormEvent } from "react";
import type { Note } from "@/contracts/account";
import { Button } from "@/components/ui/Button";
import { TextArea, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type Props = { fieldId: string; notes: Note[]; today: string; onChanged: () => void };

export function NotesSection({ fieldId, notes, today, onChanged }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState(false);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(false);
    const result = await callApi<Note>(`/api/v1/fields/${fieldId}/notes`, jsonInit("POST", { localDate: String(data.get("localDate")), body: String(data.get("body") ?? "") }));
    if (!result.ok) return setError(true);
    form.reset();
    onChanged();
  }

  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(false);
    const result = await callApi<Note>(`/api/v1/notes/${id}`, jsonInit("PATCH", { localDate: String(data.get("localDate")), body: String(data.get("body") ?? "") }));
    if (!result.ok) return setError(true);
    setEditingId(null);
    onChanged();
  }

  async function remove(id: string) {
    setError(false);
    const result = await callApi<void>(`/api/v1/notes/${id}`, { method: "DELETE" });
    if (!result.ok) return setError(true);
    onChanged();
  }

  return (
    <section aria-labelledby="notes-heading" className="space-y-3">
      <h3 id="notes-heading" className="text-base font-semibold">{t("notes.title")}</h3>
      {notes.length === 0 ? <p className="text-fg-muted">{t("notes.empty")}</p> : null}
      <ul className="space-y-2">
        {notes.map((note) => (
          <li key={note.id} className="rounded-md border border-line p-3">
            {editingId === note.id ? (
              <form onSubmit={(event) => save(event, note.id)} className="space-y-2">
                <TextInput id={`note-date-${note.id}`} name="localDate" type="date" max={today} label={t("notes.date")} defaultValue={note.localDate} required />
                <TextArea id={`note-body-${note.id}`} name="body" label={t("notes.body")} defaultValue={note.body} required maxLength={2000} />
                <div className="flex gap-2">
                  <Button type="submit">{t("notes.save")}</Button>
                  <Button variant="secondary" onClick={() => setEditingId(null)}>{t("notes.cancel")}</Button>
                </div>
              </form>
            ) : (
              <>
                <p className="text-sm text-fg-muted">{note.localDate}</p>
                <p className="whitespace-pre-wrap">{note.body}</p>
                <div className="mt-2 flex gap-2">
                  <Button variant="secondary" onClick={() => setEditingId(note.id)}>{t("notes.edit")}</Button>
                  <Button variant="secondary" onClick={() => remove(note.id)}>{t("notes.delete")}</Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="space-y-2">
        <TextInput id="note-date" name="localDate" type="date" max={today} label={t("notes.date")} defaultValue={today} required />
        <TextArea id="note-body" name="body" label={t("notes.body")} required maxLength={2000} />
        {error ? <FormMessage kind="error">{t("notes.error")}</FormMessage> : null}
        <Button type="submit">{t("notes.add")}</Button>
      </form>
    </section>
  );
}
