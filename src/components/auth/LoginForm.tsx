"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { authClient } from "@/lib/auth/client";
import { t } from "@/lib/i18n/t";

export function LoginForm() {
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(false);
    const result = await authClient.signIn.email({
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
    });
    setPending(false);
    if (result.error) {
      setError(true);
      return;
    }
    // Full navigation, not router.push: the <html> theme attributes (data-theme, data-mode, data-font, ...)
    // come from the root layout, and client-side routing never rewrites them — the workspace would open in
    // the anonymous login page's colours until a reload.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is deliberate: only the root layout can rewrite the html theme attributes
    window.location.assign("/");
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <TextInput id="email" name="email" type="email" label={t("auth.email")} autoComplete="email" required />
      <TextInput id="password" name="password" type="password" label={t("auth.password")} autoComplete="current-password" required />
      {error ? <FormMessage kind="error">{t("auth.login.error")}</FormMessage> : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("auth.login.pending") : t("auth.login.submit")}
      </Button>
      <p className="text-sm">
        <Link href="/forgot-password" className="text-primary underline">{t("auth.login.forgot")}</Link>
      </p>
      <p className="text-sm">
        {t("auth.login.noAccount")} <Link href="/register" className="text-primary underline">{t("nav.register")}</Link>
      </p>
    </form>
  );
}
