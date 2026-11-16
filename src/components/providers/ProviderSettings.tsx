"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { Connection, ProviderId } from "@/contracts/providers";
import { ConnectionCard } from "@/components/providers/ConnectionCard";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { t } from "@/lib/i18n/t";

type Props = { connections: Connection[]; providers: ProviderId[] };

export function ProviderSettings({ connections, providers }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [state, setState] = useState<"idle" | "pending" | "error">("idle");
  const [message, setMessage] = useState("");
  const refresh = () => startTransition(() => router.refresh());

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const provider = String(data.get("provider")) as ProviderId;
    setState("pending");
    const result = await callApi<Connection>("/api/v1/providers/connections", jsonInit("POST", {
      provider,
      label: String(data.get("label") ?? ""),
      apiKey: String(data.get("apiKey") ?? ""),
      ...(provider === "custom" ? { baseUrl: String(data.get("baseUrl") ?? "") } : {}),
    }));
    // The key never stays in the form, whatever the outcome.
    (form.elements.namedItem("apiKey") as HTMLInputElement).value = "";
    if (!result.ok) {
      setMessage(result.fieldErrors[0]?.message ?? result.detail ?? t("providers.add.error"));
      setState("error");
      return;
    }
    form.reset();
    setState("idle");
    refresh();
  }

  const [selectedProvider, setSelectedProvider] = useState<ProviderId | "">("");

  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-fg-muted">{t("providers.intro")}</p>

      <form onSubmit={add} className="space-y-4 rounded-lg border border-line bg-surface p-4" aria-labelledby="add-key-heading">
        <h2 id="add-key-heading" className="text-lg font-semibold">{t("providers.add.title")}</h2>
        <SelectInput id="provider" name="provider" label={t("providers.add.provider")} defaultValue={providers[0] ?? ""} onChange={(e) => setSelectedProvider(e.target.value as ProviderId | "")}>
          {providers.map((p) => <option key={p} value={p}>{t(`provider.${p}` as const)}</option>)}
        </SelectInput>
        {selectedProvider === "custom" ? (
          <TextInput id="baseUrl" name="baseUrl" label={t("providers.add.baseUrl")} hint={t("providers.add.baseUrlHint")} required maxLength={300} placeholder="https://" />
        ) : null}
        <TextInput id="label" name="label" label={t("providers.add.label")} hint={t("providers.add.labelHint")} required maxLength={60} />
        <TextInput id="apiKey" name="apiKey" type="password" autoComplete="off" spellCheck={false} label={t("providers.add.key")} hint={t("providers.add.keyHint")} required minLength={8} maxLength={512} />
        {state === "error" ? <FormMessage kind="error">{message || t("providers.add.error")}</FormMessage> : null}
        <Button type="submit" disabled={state === "pending"}>{state === "pending" ? t("providers.add.saving") : t("providers.add.submit")}</Button>
      </form>

      <section aria-labelledby="connections-heading" className="space-y-3">
        <h2 id="connections-heading" className="text-lg font-semibold">{t("providers.list.title")}</h2>
        {connections.length === 0 ? <p className="text-fg-muted">{t("providers.empty")}</p> : null}
        <ul className="space-y-3">
          {connections.map((connection) => (
            <ConnectionCard
              key={connection.id}
              connection={connection}
              hasOtherDefault={connections.some((c) => c.isDefault && c.id !== connection.id)}
              onChanged={refresh}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}
