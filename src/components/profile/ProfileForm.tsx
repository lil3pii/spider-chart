"use client";
import { useState, type FormEvent } from "react";
import type { Profile } from "@/contracts";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextArea, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { t } from "@/lib/i18n/t";

const LONG_FIELDS = [
  ["aboutMe", "profile.aboutMe"],
  ["mainPurpose", "profile.mainPurpose"],
  ["shortTermGoals", "profile.shortTermGoals"],
  ["longTermGoals", "profile.longTermGoals"],
  ["habitsToStrengthen", "profile.habitsToStrengthen"],
  ["areasToChange", "profile.areasToChange"],
] as const;

export function ProfileForm({ initial, timezones }: { initial: Profile; timezones: string[] }) {
  const [state, setState] = useState<"idle" | "pending" | "saved" | "error">("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => {
      const value = String(data.get(key) ?? "").trim();
      return value === "" ? null : value;
    };
    setState("pending");
    const response = await fetch("/api/v1/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        displayName: text("displayName"),
        preferredLanguage: String(data.get("preferredLanguage")),
        timezone: String(data.get("timezone")),
        feedbackStyle: String(data.get("feedbackStyle")),
        ...Object.fromEntries(LONG_FIELDS.map(([key]) => [key, text(key)])),
      }),
    }).catch(() => null);
    setState(response?.ok ? "saved" : "error");
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-4">
      <TextInput id="displayName" name="displayName" label={t("profile.displayName")} defaultValue={initial.displayName ?? ""} maxLength={80} />
      <SelectInput id="preferredLanguage" name="preferredLanguage" label={t("profile.language")} defaultValue={initial.preferredLanguage}>
        <option value="en">{t("language.en")}</option>
        <option value="fa">{t("language.fa")}</option>
      </SelectInput>
      <TextInput
        id="timezone"
        name="timezone"
        label={t("profile.timezone")}
        hint={t("profile.timezoneHint")}
        list="timezone-options"
        defaultValue={initial.timezone}
        required
      />
      <datalist id="timezone-options">
        {timezones.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
      <SelectInput id="feedbackStyle" name="feedbackStyle" label={t("profile.feedbackStyle")} defaultValue={initial.feedbackStyle}>
        <option value="direct">{t("profile.feedback.direct")}</option>
        <option value="balanced">{t("profile.feedback.balanced")}</option>
        <option value="gentle">{t("profile.feedback.gentle")}</option>
      </SelectInput>
      {LONG_FIELDS.map(([key, label]) => (
        <TextArea key={key} id={key} name={key} label={t(label)} defaultValue={initial[key] ?? ""} maxLength={2000} />
      ))}
      <p className="text-sm text-fg-muted">{t("profile.goalsNote")}</p>
      {state === "saved" ? <FormMessage kind="success">{t("profile.saved")}</FormMessage> : null}
      {state === "error" ? <FormMessage kind="error">{t("profile.error")}</FormMessage> : null}
      <Button type="submit" disabled={state === "pending"}>
        {state === "pending" ? t("profile.saving") : t("profile.save")}
      </Button>
    </form>
  );
}
