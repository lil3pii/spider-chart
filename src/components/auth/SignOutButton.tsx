"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { t } from "@/lib/i18n/t";

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function onClick() {
    setPending(true);
    setFailed(false);
    const result = await authClient.signOut();
    setPending(false);
    // A rejected sign-out (a blocked origin, a network error) used to be swallowed: the button appeared to do
    // nothing because the session was still alive. Say so, and do not navigate as if it had worked.
    if (result.error) {
      setFailed(true);
      return;
    }
    // Full navigation so the anonymous page re-renders without the signed-in theme attributes.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is deliberate: only the root layout can rewrite the html theme attributes
    window.location.assign("/login");
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-md px-3 text-fg hover:bg-surface-muted disabled:opacity-60"
      >
        {t("nav.logout")}
      </button>
      {failed ? (
        <span role="alert" className="text-xs text-danger">
          {t("nav.logoutError")}
        </span>
      ) : null}
    </span>
  );
}
