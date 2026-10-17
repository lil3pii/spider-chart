"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { authClient } from "@/lib/auth/client";
import { t } from "@/lib/i18n/t";

export function ForgotPasswordForm() {
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    // The same message is shown whatever the outcome so the form cannot be used to probe for accounts.
    await authClient
      .requestPasswordReset({ email: String(data.get("email") ?? ""), redirectTo: "/reset-password" })
      .catch(() => undefined);
    setPending(false);
    setDone(true);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <TextInput id="email" name="email" type="email" label={t("auth.email")} autoComplete="email" required />
      {done ? <FormMessage kind="success">{t("auth.forgot.done")}</FormMessage> : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("auth.forgot.pending") : t("auth.forgot.submit")}
      </Button>
    </form>
  );
}
