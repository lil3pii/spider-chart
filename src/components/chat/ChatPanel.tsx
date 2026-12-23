"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { MessageWithTurn, SendMessageResponse, TurnSummary } from "@/contracts/chat";
import { Button } from "@/components/ui/Button";
import { TextArea } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { AssistantAvatar } from "@/components/chat/AssistantAvatar";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

export type ChatState = {
  ready: boolean;
  providerLabel: string | null;
  modelId: string | null;
  conversationId: string | null;
  messages: MessageWithTurn[];
};

const KNOWN_ERRORS = ["NO_PROVIDER", "KEY_INVALID", "invalid_key", "permission_denied", "insufficient_credits", "rate_limited", "timeout", "network_error", "model_unavailable", "provider_error", "bad_request"] as const;
type KnownError = (typeof KNOWN_ERRORS)[number];

function errorText(code: string | undefined, detail: string): string {
  const key = [code, detail].find((c): c is KnownError => (KNOWN_ERRORS as readonly string[]).includes(c ?? ""));
  return key ? t(`chat.error.${key}` as const) : t("chat.error.generic");
}

function assessmentText(p: TurnSummary["proposals"][number]): string {
  const base = t(`completion.${p.completion}` as const);
  return p.partialRatio === null ? base : `${base} ${t("completion.partialRatio", { value: p.partialRatio * 100 })}`;
}

type Decide = (turnId: string, accepted: string[], rejected: string[]) => void;

function TurnDetails({ turn, onDecide, busy }: { turn: TurnSummary; onDecide: Decide; busy: boolean }) {
  const pending = turn.proposals.filter((p) => p.decision === "pending");
  if (turn.validationStatus === "invalid") return <p className="mt-2 text-sm text-fg-muted">{t("chat.turn.invalid")}</p>;
  return (
    <div className="mt-2 space-y-2 rounded-md border border-line p-3 text-sm">
      {turn.validationStatus === "repaired" ? <p className="text-fg-muted">{t("chat.turn.repaired")}</p> : null}
      {turn.proposals.length > 0 ? (
        <div className="space-y-2">
          <p className="font-medium">{t("chat.turn.proposals")}</p>
          <ul className="space-y-2">
            {turn.proposals.map((p) => (
              <li key={p.proposalId} className="panel-edge rounded-md border border-line-soft bg-surface-raised p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-medium">
                    <span>{p.fieldName}</span>
                    <span aria-hidden="true" className="mx-2">·</span>
                    <span>{assessmentText(p)}</span>
                  </p>
                  {p.previewScore !== null ? <span className="grad-text font-display text-xl font-semibold" aria-hidden="true">{p.previewScore.toFixed(1)}</span> : null}
                </div>
                <div className="conf mt-2 h-1 overflow-hidden rounded-full bg-surface-inset" role="presentation">
                  <span className="block h-full rounded-full" style={{ width: `${Math.round(p.confidence * 100)}%`, background: "var(--grad-score)" }} title={t("chat.turn.confidence", { value: Math.round(p.confidence * 100) })} />
                </div>
                <p aria-label={t("chat.turn.confidence", { value: Math.round(p.confidence * 100) })} className="sr-only">{t("chat.turn.confidence", { value: Math.round(p.confidence * 100) })}</p>
                <p>
                  {p.previewScore !== null ? t("chat.turn.preview", { score: p.previewScore.toFixed(1) }) : t("chat.turn.noScore")}
                  <span aria-hidden="true" className="mx-2">·</span>
                  <span className="font-medium">{t("chat.turn.unconfirmed")}</span>
                </p>
                <p className="text-fg-muted">
                  <span>{t("chat.turn.day", { date: p.localDate })}</span>
                  <span aria-hidden="true" className="mx-2">·</span>
                  <span>{t("chat.turn.expected", { value: t(`expectation.${p.expectation}` as const) })}</span>
                </p>
                <p>{p.reasoning}</p>
                {p.evidence.map((quote) => <p key={quote} className="text-fg-muted">{t("chat.turn.evidence", { quote })}</p>)}
                {p.decision === "pending" ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => onDecide(turn.id, [p.proposalId], [])}>{t("chat.confirm.accept")}</Button>
                    <Button variant="secondary" disabled={busy} onClick={() => onDecide(turn.id, [], [p.proposalId])}>{t("chat.confirm.reject")}</Button>
                  </div>
                ) : (
                  <p className="mt-1 font-medium">{p.decision === "accepted" ? t("chat.decision.accepted") : t("chat.decision.rejected")}</p>
                )}
              </li>
            ))}
          </ul>
          {pending.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => onDecide(turn.id, pending.map((p) => p.proposalId), [])}>{t("chat.confirm.acceptAll")}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => onDecide(turn.id, [], pending.map((p) => p.proposalId))}>{t("chat.confirm.rejectAll")}</Button>
            </div>
          ) : null}
          {pending.length > 0 ? <p className="text-fg-muted">{t("chat.turn.notConfirmed")}</p> : null}
        </div>
      ) : null}
      {turn.missingInformation.length > 0 ? (
        <div>
          <p className="font-medium">{t("chat.turn.questions")}</p>
          <ul className="list-disc ps-5">{turn.missingInformation.map((q) => <li key={q.question}>{q.question}</li>)}</ul>
        </div>
      ) : null}
      {turn.warnings.length > 0 ? (
        <div>
          <p className="font-medium">{t("chat.turn.warnings")}</p>
          <ul className="list-disc ps-5 text-fg-muted">{turn.warnings.map((w) => <li key={w.message}>{w.message}</li>)}</ul>
        </div>
      ) : null}
      {turn.notesSuggestions.length > 0 ? (
        <div>
          <p className="font-medium">{t("chat.turn.notes")}</p>
          <ul className="list-disc ps-5">
            {turn.notesSuggestions.map((n) => {
              const fieldName = turn.proposals.find((p) => p.fieldId === n.fieldId)?.fieldName;
              return <li key={n.body} dir="auto">{fieldName ? `${fieldName}: ` : ""}{n.body}</li>;
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ChatPanel({ chat }: { chat: ChatState }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");
  const [error, setError] = useState("");
  const [conversations, setConversations] = useState<{ id: string; title: string | null }[]>([]);
  // One id per logical message: a retry of the same text reuses it, so the server never records the message twice.
  const idRef = useRef<string | null>(null);
  const refresh = () => startTransition(() => router.refresh());

  // Conversation history usability (D-81 follow-up): list past conversations, switch and delete.
  useEffect(() => {
    void (async () => {
      const result = await callApi<{ items: { id: string; title: string | null }[] }>("/api/v1/conversations");
      if (result.ok) setConversations(result.data.items);
    })();
  }, [chat.conversationId]);
  const [deciding, setDeciding] = useState(false);
  const [decisionNote, setDecisionNote] = useState<{ kind: "error" | "success"; lines: string[] } | null>(null);
  const names = new Map(chat.messages.flatMap((m) => (m.turn ? m.turn.proposals.map((p) => [p.proposalId, p.fieldName] as const) : [])));

  // Each click is its own decision, so it gets its own Idempotency-Key; the server also refuses to decide a proposal twice.
  async function decide(turnId: string, accepted: string[], rejected: string[]) {
    setDeciding(true);
    setDecisionNote(null);
    const result = await callApi<{ skipped: { proposalId: string; reason: "field_unavailable" | "no_expectation" | "planned_rest" | "not_excusable" | "unknown" }[] }>(
      `/api/v1/ai-turns/${turnId}/confirm`,
      { ...jsonInit("POST", { acceptedProposalIds: accepted, rejectedProposalIds: rejected }), headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() } },
    );
    setDeciding(false);
    if (!result.ok) {
      const already = result.fieldErrors.some((e) => e.code === "ALREADY_DECIDED");
      setDecisionNote({ kind: "error", lines: [already ? t("chat.confirm.conflict") : t("chat.confirm.error")] });
      if (already) refresh();
      return;
    }
    if (result.data.skipped.length > 0) {
      setDecisionNote({ kind: "success", lines: result.data.skipped.map((s) => t(`chat.confirm.skipped.${s.reason}` as const, { name: names.get(s.proposalId) ?? "" })) });
    }
    refresh();
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chat.ready || text.trim() === "") return;
    idRef.current ??= crypto.randomUUID();
    setState("sending");
    const result = await callApi<SendMessageResponse>("/api/v1/chat/messages", jsonInit("POST", { clientMessageId: idRef.current, conversationId: chat.conversationId, content: text.trim() }));
    if (!result.ok) {
      setError(errorText(result.fieldErrors[0]?.code, result.detail));
      setState("error");
      return;
    }
    idRef.current = null;
    setText("");
    setState("idle");
    refresh();
  }

  async function newConversation() {
    const result = await callApi<unknown>("/api/v1/conversations", jsonInit("POST", {}));
    if (result.ok) refresh();
  }

  function switchConversation(id: string) {
    router.push(id ? `/?conversation=${id}` : "/");
  }

  async function deleteConversation(id: string) {
    if (!window.confirm(t("chat.history.confirm"))) return;
    const result = await callApi<unknown>(`/api/v1/conversations/${id}`, { method: "DELETE" });
    if (result.ok) {
      setConversations((current) => current.filter((c) => c.id !== id));
      refresh();
    }
  }

  return (
    <section className="panel-edge glass relative flex max-h-[calc(100dvh-1.5rem)] flex-col rounded-lg border border-line bg-surface p-4" aria-labelledby="chat-heading">
      <div className="flex flex-wrap items-center gap-3">
        <AssistantAvatar label={t("avatar.label")} />
        <h2 id="chat-heading" className="me-auto text-lg font-semibold">{t("chat.title")}</h2>
        {chat.conversationId ? <Button variant="secondary" onClick={newConversation}>{t("chat.new")}</Button> : null}
      </div>
      {conversations.length > 1 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <label className="text-fg-muted" htmlFor="chat-history">{t("chat.history.label")}</label>
          <select
            id="chat-history"
            className="min-h-9 rounded-md border border-line bg-surface px-2"
            value={chat.conversationId ?? ""}
            onChange={(e) => switchConversation(e.target.value)}
          >
            {conversations.map((c) => <option key={c.id} value={c.id}>{c.title ?? t("chat.history.untitled")}</option>)}
          </select>
          {chat.conversationId ? <Button variant="secondary" onClick={() => deleteConversation(chat.conversationId as string)}>{t("chat.history.delete")}</Button> : null}
        </div>
      ) : null}
      <p className="mt-1 text-fg-muted">{t("chat.intro")}</p>

      {!chat.ready ? (
        <div className="mt-3 space-y-2 rounded-md bg-surface-muted p-3">
          <p>{t("chat.noProvider")}</p>
          <Link href="/settings" className="inline-flex min-h-11 items-center text-primary underline">{t("chat.noProvider.link")}</Link>
        </div>
      ) : (
        <p className="mt-1 text-sm text-fg-muted">{t("chat.using", { label: chat.providerLabel ?? "", model: chat.modelId ?? "" })}</p>
      )}

      <div role="log" aria-live="polite" className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pe-1">
        {chat.messages.length === 0 ? <p className="text-fg-muted">{t("chat.empty")}</p> : null}
        {chat.messages.map((m) => (
          <div key={m.id} className={`rounded-md p-3 ${m.role === "user" ? "bubble-user" : "panel-edge border border-line-soft bg-surface-raised"}`}>
            <p className="text-sm font-medium text-fg-muted">
              {m.role === "assistant" ? <span aria-hidden="true" className="me-2 inline-block h-3.5 w-3.5 rounded-full align-middle" style={{ background: "conic-gradient(from 200deg, var(--primary), var(--accent), var(--primary))" }} /> : null}
              {m.role === "user" ? t("chat.you") : t("chat.assistant")}
            </p>
            <p className="whitespace-pre-wrap" dir="auto">{m.content}</p>
            {m.turn ? <TurnDetails turn={m.turn} onDecide={decide} busy={deciding} /> : null}
          </div>
        ))}
      </div>

      {decisionNote ? (
        <div className="mt-2 space-y-1" role={decisionNote.kind === "error" ? "alert" : "status"}>
          {decisionNote.kind === "success" ? <p className="font-medium">{t("chat.confirm.skippedTitle")}</p> : null}
          {decisionNote.lines.map((line) => <p key={line} className={decisionNote.kind === "error" ? "font-medium text-danger" : "text-fg-muted"}>{line}</p>)}
        </div>
      ) : null}

      <form onSubmit={send} className="composer mt-3 shrink-0 space-y-2">
        <TextArea id="chat-input" label={t("chat.input")} value={text} onChange={(e) => { idRef.current = null; setText(e.target.value); }} maxLength={4000} disabled={!chat.ready} dir="auto" />
        {state === "error" ? <FormMessage kind="error">{error}</FormMessage> : null}
        {state === "sending" ? <p role="status" className="text-fg-muted">{t("chat.sending")}</p> : null}
        <Button type="submit" className="sheen w-full" disabled={!chat.ready || state === "sending" || text.trim() === ""}>{t("chat.send")}</Button>
      </form>
    </section>
  );
}
