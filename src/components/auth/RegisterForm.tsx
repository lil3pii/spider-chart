"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { authClient } from "@/lib/auth/client";
import { t } from "@/lib/i18n/t";

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(false);
    // Generic failure message on purpose: it must not reveal whether an email is already registered.
    const result = await authClient.signUp.email({
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
    });
    if (result.error) {
      setPending(false);
      setError(true);
      return;
    }
    // Store language and time zone; failure here must not block the new account.
    await fetch("/api/v1/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        preferredLanguage: String(data.get("language") ?? "en"),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    }).catch(() => undefined);
    setPending(false);
    router.push("/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <TextInput id="name" name="name" label={t("auth.name")} autoComplete="name" required maxLength={80} />
      <TextInput id="email" name="email" type="email" label={t("auth.email")} autoComplete="email" required />
      <TextInput
        id="password"
        name="password"
        type="password"
        label={t("auth.password")}
        hint={t("auth.passwordHint")}
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        required
      />
      <SelectInput id="language" name="language" label={t("auth.language")} defaultValue="en">
        <option value="en">{t("language.en")}</option>
        <option value="fa">{t("language.fa")}</option>
      </SelectInput>
      {error ? <FormMessage kind="error">{t("auth.register.error")}</FormMessage> : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("auth.register.pending") : t("auth.register.submit")}
      </Button>
      <p className="text-sm">
        {t("auth.register.hasAccount")} <Link href="/login" className="text-primary underline">{t("nav.login")}</Link>
      </p>
    </form>
  );
}
