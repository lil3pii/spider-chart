"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { MemoryItem } from "@/contracts/chat";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextArea } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

const CATEGORIES = ["profile", "goal", "conversation", "activity", "long_term_summary", "field_history"] as const;

function Item({ item, onChanged }: { item: MemoryItem; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>, confirm: boolean) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(false);
    const result = await callApi<MemoryItem>(`/api/v1/memory/${item.id}`, jsonInit("PATCH", { content: String(data.get("content") ?? ""), ...(confirm ? { status: "confirmed" } : {}) }));
    if (!result.ok) return setError(true);
    setEditing(false);
    onChanged();
  }
  async function confirm() {
    setError(false);
    const result = await callApi<MemoryItem>(`/api/v1/memory/${item.id}`, jsonInit("PATCH", { status: "confirmed" }));
    if (!result.ok) return setError(true);
    onChanged();
  }
  async function remove() {
    setError(false);
    const result = await callApi<void>(`/api/v1/memory/${item.id}`, { method: "DELETE" });
    if (!result.ok) return setError(true);
    onChanged();
  }

  return (
    <li className="rounded-md border border-line p-3">
      <p className="text-sm text-fg-muted">
        <span>{t(`memory.category.${item.category}` as const)}</span>
        <span aria-hidden="true" className="mx-2">·</span>
        <span>{t(`memory.source.${item.source}` as const)}</span>
      </p>
      {editing ? (
        <form onSubmit={(e) => save(e, false)} className="mt-2 space-y-2">
          <TextArea id={`memory-${item.id}`} name="content" label={t("memory.content")} defaultValue={item.content} required maxLength={500} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{t("memory.save")}</Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>{t("memory.cancel")}</Button>
          </div>
        </form>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-wrap" dir="auto">{item.content}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {item.status === "pending" ? <Button onClick={confirm}>{t("memory.confirm")}</Button> : null}
            <Button variant="secondary" onClick={() => setEditing(true)}>{t("memory.edit")}</Button>
            <Button variant="secondary" onClick={remove}>{t("memory.delete")}</Button>
          </div>
        </>
      )}
      {error ? <div className="mt-2"><FormMessage kind="error">{t("memory.error")}</FormMessage></div> : null}
    </li>
  );
}

export function MemoryManager({ items }: { items: MemoryItem[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [error, setError] = useState(false);
  const refresh = () => startTransition(() => router.refresh());
  const pending = items.filter((i) => i.status === "pending");
  const confirmed = items.filter((i) => i.status === "confirmed");

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(false);
    const result = await callApi<MemoryItem>("/api/v1/memory", jsonInit("POST", { category: String(data.get("category")), content: String(data.get("content") ?? "") }));
    if (!result.ok) return setError(true);
    form.reset();
    refresh();
  }

  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-fg-muted">{t("memory.intro")}</p>

      <form onSubmit={add} className="space-y-3 rounded-lg border border-line bg-surface p-4" aria-labelledby="memory-add-heading">
        <h2 id="memory-add-heading" className="text-lg font-semibold">{t("memory.add")}</h2>
        <SelectInput id="memory-category" name="category" label={t("memory.category")} defaultValue="goal">
          {CATEGORIES.map((c) => <option key={c} value={c}>{t(`memory.category.${c}` as const)}</option>)}
        </SelectInput>
        <TextArea id="memory-content" name="content" label={t("memory.content")} required maxLength={500} />
        {error ? <FormMessage kind="error">{t("memory.error")}</FormMessage> : null}
        <Button type="submit">{t("memory.save")}</Button>
      </form>

      <section aria-labelledby="memory-pending-heading" className="space-y-2">
        <h2 id="memory-pending-heading" className="text-lg font-semibold">{t("memory.pending")}</h2>
        {pending.length === 0 ? <p className="text-fg-muted">{t("memory.empty")}</p> : null}
        <ul className="space-y-2">{pending.map((item) => <Item key={`${item.id}-${item.updatedAt}`} item={item} onChanged={refresh} />)}</ul>
      </section>

      <section aria-labelledby="memory-confirmed-heading" className="space-y-2">
        <h2 id="memory-confirmed-heading" className="text-lg font-semibold">{t("memory.confirmed")}</h2>
        {confirmed.length === 0 ? <p className="text-fg-muted">{t("memory.empty")}</p> : null}
        <ul className="space-y-2">{confirmed.map((item) => <Item key={`${item.id}-${item.updatedAt}`} item={item} onChanged={refresh} />)}</ul>
      </section>
    </div>
  );
}
