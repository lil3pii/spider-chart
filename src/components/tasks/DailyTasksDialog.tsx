"use client";
// Daily tasks window: a small dialog opened from the chart header. A task is plain text tied to one day;
// after it is added the checkbox sits in front of it, and ticking it plays the chosen tick mark (see
// TickGlyphs.tsx and the "Tick mark styles" rules in globals.css) together with the fill that runs
// through the row. A row that was already done when the window opens shows the finished state without
// replaying the animation: only a tick the user just made carries the transient `.task-fresh` class.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import type { DailyTask, DailyTaskList } from "@/contracts/tasks";
import { Button } from "@/components/ui/Button";
import { FormMessage } from "@/components/ui/FormMessage";
import { TickGlyph, type TaskTickStyle } from "@/components/tasks/TickGlyphs";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

const inputClass =
  "mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3 py-2 text-fg placeholder:text-fg-muted";

/** How long `.task-fresh` stays on a just-ticked row: longer than every mark's entrance animation. */
const FRESH_MS = 1500;

type Props = { today: string; tickStyle: TaskTickStyle; heartColor: string };

export function DailyTasksDialog({ today, tickStyle, heartColor }: Props) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [items, setItems] = useState<DailyTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  // Bumped by every local mutation (add / tick / delete). A list request that started before the mutation
  // must not overwrite the newer local state when it lands — that race made a freshly added task vanish.
  const version = useRef(0);
  // Guards a double-click / Enter twice before React re-renders the disabled button: one request, one task.
  const addingRef = useRef(false);
  // Ids ticked in this session; the transient class that starts the mark's entrance animation.
  const [fresh, setFresh] = useState<Record<string, true>>({});
  const freshTimers = useRef<number[]>([]);
  useEffect(() => () => {
    for (const timer of freshTimers.current) window.clearTimeout(timer);
  }, []);

  function markFresh(id: string) {
    setFresh((current) => ({ ...current, [id]: true }));
    const timer = window.setTimeout(() => {
      setFresh((current) => {
        if (!current[id]) return current;
        const next = { ...current };
        delete next[id];
        return next;
      });
    }, FRESH_MS);
    freshTimers.current.push(timer);
  }

  const load = useCallback(async (forDate: string) => {
    const seq = sequence.current + 1;
    sequence.current = seq;
    const startedAt = version.current;
    setLoading(true);
    setLoadError(false);
    const result = await callApi<DailyTaskList>(`/api/v1/tasks?date=${encodeURIComponent(forDate)}`);
    if (sequence.current !== seq) return; // the user picked another day meanwhile
    setLoading(false);
    if (!result.ok) {
      setLoadError(true);
      return;
    }
    if (version.current !== startedAt) return; // a mutation happened meanwhile; the local list is newer
    setItems(result.data.items);
  }, []);

  function openWindow() {
    setTitle("");
    setSaveError(false);
    setItems([]);
    setDate(today);
    setOpen(true);
    void load(today);
  }

  function closeWindow() {
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function changeDate(next: string) {
    if (!next) return; // the date input is briefly empty while the user types
    setDate(next);
    setItems([]);
    void load(next);
  }

  function goToday() {
    if (date === today) return;
    setDate(today);
    setItems([]);
    void load(today);
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = title.trim();
    if (!text || addingRef.current) return;
    addingRef.current = true;
    version.current += 1;
    setAdding(true);
    setSaveError(false);
    const result = await callApi<DailyTask>("/api/v1/tasks", jsonInit("POST", { localDate: date, title: text }));
    addingRef.current = false;
    setAdding(false);
    if (!result.ok) {
      setSaveError(true);
      return;
    }
    setItems((current) => [...current, result.data]);
    setTitle("");
    inputRef.current?.focus();
  }

  async function toggle(task: DailyTask) {
    const next = !task.done;
    version.current += 1;
    setSaveError(false);
    // Optimistic: the tick has to draw the moment it is clicked, not after the round trip.
    setItems((current) =>
      current.map((item) => (item.id === task.id ? { ...item, done: next, completedAt: next ? new Date().toISOString() : null } : item)),
    );
    if (next) markFresh(task.id);
    const result = await callApi<DailyTask>(`/api/v1/tasks/${task.id}`, jsonInit("PATCH", { done: next }));
    if (!result.ok) {
      setItems((current) => current.map((item) => (item.id === task.id ? task : item)));
      setSaveError(true);
      return;
    }
    setItems((current) => current.map((item) => (item.id === task.id ? result.data : item)));
  }

  async function remove(task: DailyTask) {
    version.current += 1;
    setSaveError(false);
    const result = await callApi<void>(`/api/v1/tasks/${task.id}`, { method: "DELETE" });
    if (!result.ok) {
      setSaveError(true);
      return;
    }
    setItems((current) => current.filter((item) => item.id !== task.id));
  }

  const doneCount = items.filter((item) => item.done).length;

  return (
    <>
      <Button variant="secondary" data-testid="tasks-open" data-tour="tasks" onClick={openWindow} className="gap-1.5">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
          <path d="M4 7.5 L7 10.5 L12 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 16.5 L7 19.5 L12 13.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 8 L20 8 M15 17 L20 17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        {t("tasks.open")}
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label={t("tasks.close")}
            className="absolute inset-0 w-full cursor-default bg-black/45"
            onClick={closeWindow}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tasks-dialog-heading"
            className="task-window relative flex max-h-[min(38rem,88vh)] w-full max-w-md flex-col gap-3 rounded-2xl border border-line p-4"
            style={{ "--tick-heart": heartColor } as CSSProperties}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="tasks-dialog-heading" className="text-lg font-semibold">{t("tasks.title")}</h2>
                <p className="mt-0.5 text-sm text-fg-muted">{t("tasks.intro")}</p>
              </div>
              <button type="button" onClick={closeWindow} aria-label={t("tasks.close")} className="task-close shrink-0">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                  <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-40 flex-1">
                <label htmlFor="tasks-date" className="block text-sm font-medium text-fg">{t("tasks.date")}</label>
                <input id="tasks-date" type="date" value={date} onChange={(event) => changeDate(event.target.value)} className={inputClass} />
              </div>
              <Button variant="secondary" onClick={goToday} disabled={date === today}>{t("tasks.today")}</Button>
            </div>

            <form onSubmit={add} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="tasks-new" className="block text-sm font-medium text-fg">{t("tasks.newLabel")}</label>
                <input
                  id="tasks-new"
                  ref={inputRef}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={t("tasks.placeholder")}
                  maxLength={200}
                  autoComplete="off"
                  className={inputClass}
                />
              </div>
              <Button type="submit" disabled={adding || title.trim().length === 0}>{adding ? t("tasks.adding") : t("tasks.add")}</Button>
            </form>

            {loadError ? <FormMessage kind="error">{t("tasks.loadError")}</FormMessage> : null}
            {saveError ? <FormMessage kind="error">{t("tasks.saveError")}</FormMessage> : null}

            <div className="min-h-0 flex-1 overflow-y-auto pe-1" aria-busy={loading}>
              {loading && items.length === 0 ? <p className="py-2 text-sm text-fg-muted">{t("tasks.loading")}</p> : null}
              {!loading && !loadError && items.length === 0 ? <p className="py-2 text-sm text-fg-muted">{t("tasks.empty")}</p> : null}
              <ul className="space-y-2">
                {items.map((task) => {
                  const slashed = task.done && tickStyle === "slash";
                  const rowClass = [
                    "task-row flex items-center gap-2.5 rounded-xl border border-line/80 bg-surface px-2.5 py-2",
                    task.done ? "is-done" : "",
                    fresh[task.id] ? "task-fresh" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <li key={task.id} data-tick={tickStyle} className={rowClass}>
                      {/* Completion fill: a layer clipped to the row that runs from the start edge to the end. */}
                      <span className="task-fill-clip" aria-hidden="true">
                        <span className="task-fill" />
                      </span>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={task.done}
                        aria-label={t("tasks.toggle", { title: task.title })}
                        className="task-check shrink-0"
                        onClick={() => void toggle(task)}
                      >
                        <TickGlyph style={tickStyle} />
                      </button>
                      {slashed ? (
                        <span className="task-slash-text min-w-0 flex-1 break-words text-sm text-fg-muted" dir="auto">
                          <span className="task-slash-half task-slash-top" aria-hidden="true">{task.title}</span>
                          <span className="task-slash-half task-slash-bottom" aria-hidden="true">{task.title}</span>
                          <span className="sr-only">{task.title}</span>
                        </span>
                      ) : (
                        <span className={task.done ? "task-done min-w-0 flex-1 break-words text-sm" : "min-w-0 flex-1 break-words text-sm text-fg"} dir="auto">{task.title}</span>
                      )}
                      {slashed ? <span className="task-cut-line" aria-hidden="true" /> : null}
                      <button
                        type="button"
                        aria-label={t("tasks.delete", { title: task.title })}
                        className="task-remove shrink-0"
                        onClick={() => void remove(task)}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                          <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {items.length > 0 ? (
              <p className="text-xs text-fg-muted" role="status">
                {doneCount === items.length ? t("tasks.allDone") : t("tasks.progress", { done: doneCount, total: items.length })}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
