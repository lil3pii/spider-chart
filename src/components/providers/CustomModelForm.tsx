"use client";
// Manual model selection for CUSTOM providers (D-82): they have no model catalog, so the model id
// is entered exactly as the provider documents it. The default-provider confirmation rules are the
// same as for catalog-based providers.
import { useState } from "react";
import type { Connection } from "@/contracts/providers";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type Breadth = Connection["contextBreadth"];
const BREADTHS: Breadth[] = ["current_conversation", "memory_summary", "broader_relevant"];

type Props = { connection: Connection; hasOtherDefault: boolean; onDone: () => void; onCancel: () => void };

export function CustomModelForm({ connection, hasOtherDefault, onDone, onCancel }: Props) {
  const [modelId, setModelId] = useState(connection.defaultModelId ?? "");
  const [breadth, setBreadth] = useState<Breadth>(connection.contextBreadth);
  const [ack, setAck] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [error, setError] = useState("");
  const saving = state === "saving";

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("saving");
    const result = await callApi<Connection>("/api/v1/providers/default", jsonInit("PUT", {
      connectionId: connection.id, modelId: modelId.trim(), contextBreadth: breadth, acknowledgedSwitchNotice: ack,
    }));
    if (!result.ok) {
      setError(result.fieldErrors[0]?.message ?? t("default.error"));
      setState("error");
      return;
    }
    onDone();
  }

  const canSave = modelId.trim() !== "" && !saving;

  return (
    <form onSubmit={save} className="mt-3 space-y-3 rounded-md border border-line p-3">
      <p className="text-sm text-fg-muted">{t("custom.model.hint")}</p>
      <TextInput id={`model-${connection.id}`} label={t("custom.model.label")} value={modelId} onChange={(e) => setModelId(e.target.value)} required maxLength={200} dir="auto" />
      <fieldset className="space-y-1">
        <legend className="font-medium">{t("default.breadth")}</legend>
        {BREADTHS.map((b) => (
          <label key={b} className="flex min-h-11 items-center gap-2">
            <input type="radio" name={`breadth-${connection.id}`} checked={breadth === b} onChange={() => setBreadth(b)} className="h-5 w-5" />
            {t(`default.breadth.${b}` as const)}
          </label>
        ))}
      </fieldset>
      {hasOtherDefault ? (
        <div className="space-y-2 rounded-md bg-surface-muted p-3">
          <p>{t("default.switchNotice")}</p>
          <label className="flex min-h-11 items-center gap-2 font-medium">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="h-5 w-5" />
            {t("default.switchAck")}
          </label>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!canSave || saving}>{saving ? t("default.saving") : t("default.save")}</Button>
        <Button variant="secondary" onClick={onCancel}>{t("connection.cancel")}</Button>
      </div>
      {state === "error" ? <FormMessage kind="error">{error}</FormMessage> : null}
    </form>
  );
}
