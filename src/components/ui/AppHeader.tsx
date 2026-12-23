import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";

const linkClass =
  "inline-flex min-h-11 items-center rounded-md px-3 text-fg hover:bg-surface-muted focus-visible:bg-surface-muted";

export async function AppHeader() {
  const user = await getSessionUser();
  return (
    <header className="glass panel-edge border-b border-line bg-surface">
      <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-2 px-4 py-2">
        <Link href="/" className="me-auto inline-flex min-h-11 items-center gap-2 text-lg font-semibold text-fg">
          <svg viewBox="0 0 26 26" aria-hidden="true" className="h-6 w-6">
            <circle cx="13" cy="13" r="9" fill="none" stroke="hsl(var(--primary))" strokeWidth="1.4" opacity="0.55" />
            <circle cx="13" cy="13" r="5" fill="none" stroke="hsl(var(--primary))" strokeWidth="1.4" opacity="0.55" />
            <circle cx="22" cy="13" r="2.2" fill="hsl(var(--primary))" />
            <circle cx="5.5" cy="8" r="1.8" fill="hsl(var(--primary))" />
            <circle cx="9" cy="21" r="1.8" fill="hsl(var(--primary))" />
            <circle cx="13" cy="13" r="2.6" fill="hsl(var(--accent))" />
          </svg>
          {t("app.name")}
        </Link>
        <nav aria-label={t("a11y.primaryNavigation")} className="flex flex-wrap items-center gap-1">
          {user ? (
            <>
              <Link href="/" className={linkClass}>{t("nav.workspace")}</Link>
              <Link href="/memory" data-tour="memory" className={linkClass}>{t("nav.memory")}</Link>
              <Link href="/usage" className={linkClass}>{t("nav.usage")}</Link>
              <Link href="/profile" className={linkClass}>{t("nav.profile")}</Link>
              <Link href="/settings" data-tour="settings" className={linkClass}>{t("nav.settings")}</Link>
              <SignOutButton />
            </>
          ) : (
            <>
              <Link href="/login" className={linkClass}>{t("nav.login")}</Link>
              <Link href="/register" className={linkClass}>{t("nav.register")}</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
