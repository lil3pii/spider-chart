"use client";
import { useState, type FormEvent } from "react";
import type { Connection } from "@/contracts/providers";
import { ModelPicker } from "@/components/providers/ModelPicker";
import { CustomModelForm } from "@/components/providers/CustomModelForm";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type Mode = "idle" | "rename" | "replace" | "model";
type TestResult = { ok: boolean; status: Connection["status"]; errorCode: Connection["lastError"] };

type Props = { connection: Connection; hasOtherDefault: boolean; onChanged: () => void };

export function ConnectionCard({ connection, hasOtherDefault, onChanged }: Props) {
  const [mode, setMode] = useState<Mode>("idle");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  async function test() {
    setBusy(true);
    setMessage(null);
    const result = await callApi<TestResult>(`/api/v1/providers/connections/${connection.id}/test`, { method: "POST" });
    setBusy(false);
    // Show the server's own reason when there is one: a generic "the test could not be run" hides whether the
    // request was rejected (CSRF/origin), rate limited, or the provider itself failed.
    if (!result.ok) return setMessage({ kind: "error", text: result.detail || t("connection.testFailed") });
    onChanged();
  }

  async function patch(event: FormEvent<HTMLFormElement>, field: "label" | "apiKey", errorKey: "connection.rename.error" | "connection.replace.error") {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem(field) as HTMLInputElement;
    setBusy(true);
    setMessage(null);
    const result = await callApi<Connection>(`/api/v1/providers/connections/${connection.id}`, jsonInit("PATCH", { [field]: input.value }));
    input.value = ""; // a pasted key does not stay in the page
    setBusy(false);
    if (!result.ok) return setMessage({ kind: "error", text: result.fieldErrors[0]?.message ?? t(errorKey) });
    setMode("idle");
    onChanged();
  }

  async function remove() {
    if (!window.confirm(t("connection.delete.confirm", { label: connection.label }))) return;
    setBusy(true);
    const result = await callApi<void>(`/api/v1/providers/connections/${connection.id}`, { method: "DELETE" });
    setBusy(false);
    if (!result.ok) return setMessage({ kind: "error", text: t("connection.delete.error") });
    onChanged();
  }

  return (
    <li className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
            <span className="truncate">{connection.label}</span>
            {connection.isDefault ? <span className="rounded-md border border-line px-2 text-sm font-medium">{t("connection.default")}</span> : null}
          </h3>
          <p className="text-fg-muted">
            <span>{t(`provider.${connection.provider}` as const)}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>{t("connection.key", { mask: connection.keyMask })}</span>
          </p>
          <p className="font-medium">{t(`connection.status.${connection.status}` as const)}</p>
          {connection.lastError ? <p className="text-sm text-danger">{t(`connection.error.${connection.lastError}` as const)}</p> : null}
          {connection.lastValidatedAt ? <p className="text-sm text-fg-muted">{t("connection.lastValidated", { date: connection.lastValidatedAt.slice(0, 10) })}</p> : null}
          <p className="text-sm text-fg-muted">{connection.defaultModelId ? t("connection.defaultModel", { model: connection.defaultModelId }) : t("connection.noModel")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={test} disabled={busy}>{busy ? t("connection.testing") : t("connection.test")}</Button>
          <Button variant="secondary" onClick={() => setMode("model")} disabled={busy}>{t("connection.setDefault")}</Button>
          <Button variant="secondary" onClick={() => setMode("rename")} disabled={busy}>{t("connection.rename")}</Button>
          <Button variant="secondary" onClick={() => setMode("replace")} disabled={busy}>{t("connection.replace")}</Button>
          <Button variant="secondary" onClick={remove} disabled={busy}>{t("connection.delete")}</Button>
        </div>
      </div>

      {mode === "rename" ? (
        <form onSubmit={(e) => patch(e, "label", "connection.rename.error")} className="mt-3 space-y-2">
          <TextInput id={`label-${connection.id}`} name="label" label={t("connection.newLabel")} defaultValue={connection.label} required maxLength={60} />
          <div className="flex gap-2"><Button type="submit" disabled={busy}>{t("connection.save")}</Button><Button variant="secondary" onClick={() => setMode("idle")}>{t("connection.cancel")}</Button></div>
        </form>
      ) : null}

      {mode === "replace" ? (
        <form onSubmit={(e) => patch(e, "apiKey", "connection.replace.error")} className="mt-3 space-y-2">
          <TextInput id={`key-${connection.id}`} name="apiKey" type="password" autoComplete="off" spellCheck={false} label={t("connection.newKey")} hint={t("providers.add.keyHint")} required minLength={8} maxLength={512} />
          <div className="flex gap-2"><Button type="submit" disabled={busy}>{t("connection.save")}</Button><Button variant="secondary" onClick={() => setMode("idle")}>{t("connection.cancel")}</Button></div>
        </form>
      ) : null}

      {mode === "model" ? (
        connection.provider === "custom" ? (
          <CustomModelForm connection={connection} hasOtherDefault={hasOtherDefault} onDone={() => { setMode("idle"); onChanged(); }} onCancel={() => setMode("idle")} />
        ) : (
          <ModelPicker connection={connection} hasOtherDefault={hasOtherDefault} onDone={() => { setMode("idle"); onChanged(); }} onCancel={() => setMode("idle")} />
        )
      ) : null}

      {message ? <div className="mt-2"><FormMessage kind={message.kind}>{message.text}</FormMessage></div> : null}
    </li>
  );
}
