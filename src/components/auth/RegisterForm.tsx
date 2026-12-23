"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { authClient } from "@/lib/auth/client";
import { t } from "@/lib/i18n/t";

/** The failure the user actually hit, instead of one generic sentence for every cause. */
type Failure = "error" | "exists" | "weak" | "blocked";

/**
 * Maps a sign-up failure to something the user can act on. The generic message is kept for a duplicate
 * address (it must not confirm which emails are registered), but a rejected origin or a short password is
 * reported as itself: those are configuration and input problems, and hiding them cost real debugging time.
 */
function failureOf(status: number | undefined, code: string | undefined): Failure {
  if (code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") return "exists";
  if (code === "PASSWORD_TOO_SHORT" || code === "PASSWORD_TOO_LONG") return "weak";
  if (status === 403 || status === 401) return "blocked";
  if (code === "INVALID_ORIGIN" || code === "INVALID_CALLBACK_URL") return "blocked";
  return "error";
}

export function RegisterForm() {
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setFailure(null);
    const result = await authClient.signUp.email({
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
    });
    if (result.error) {
      setPending(false);
      setFailure(failureOf(result.error.status, result.error.code));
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
    // Full navigation so the root layout re-renders the signed-in theme attributes (see LoginForm).
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is deliberate: only the root layout can rewrite the html theme attributes
    window.location.assign("/");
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
      {failure ? (
        <FormMessage kind="error">
          {t(
            ({
              error: "auth.register.error",
              exists: "auth.register.errorExists",
              weak: "auth.register.errorWeak",
              blocked: "auth.register.errorBlocked",
            } as const)[failure],
          )}
        </FormMessage>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("auth.register.pending") : t("auth.register.submit")}
      </Button>
      <p className="text-sm">
        {t("auth.register.hasAccount")} <Link href="/login" className="text-primary underline">{t("nav.login")}</Link>
      </p>
    </form>
  );
}
