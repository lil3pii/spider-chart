"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { authClient } from "@/lib/auth/client";
import { t } from "@/lib/i18n/t";

export function ResetPasswordForm({ token }: { token: string | null }) {
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">("idle");

  if (!token) return <FormMessage kind="error">{t("auth.reset.missingToken")}</FormMessage>;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const data = new FormData(event.currentTarget);
    setState("pending");
    const result = await authClient.resetPassword({ newPassword: String(data.get("password") ?? ""), token });
    setState(result.error ? "error" : "done");
  }

  if (state === "done") {
    return (
      <div className="space-y-4">
        <FormMessage kind="success">{t("auth.reset.done")}</FormMessage>
        <Link href="/login" className="text-primary underline">{t("nav.login")}</Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <TextInput
        id="password"
        name="password"
        type="password"
        label={t("auth.newPassword")}
        hint={t("auth.passwordHint")}
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        required
      />
      {state === "error" ? <FormMessage kind="error">{t("auth.reset.error")}</FormMessage> : null}
      <Button type="submit" disabled={state === "pending"}>
        {state === "pending" ? t("auth.reset.pending") : t("auth.reset.submit")}
      </Button>
    </form>
  );
}
