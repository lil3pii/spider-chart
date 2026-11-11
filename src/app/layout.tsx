import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { AppHeader } from "@/components/ui/AppHeader";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { getSettings } from "@/lib/services/profile";
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, hexToHslTriplet, pickOnColor } from "@/lib/theme/appearance";
import "./globals.css";

export const metadata: Metadata = {
  title: t("app.name"),
  description: t("app.description"),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Appearance comes from the signed-in user's settings; public pages render the token defaults.
  // Stored defaults are skipped so the CSS tokens remain the single source for the default look.
  const user = await getSessionUser();
  const settings = user ? await getSettings(user.id) : null;
  const theme = settings?.theme ?? "system";
  const font = settings?.fontFamily ?? "system";
  const motion = settings?.reducedMotion ?? "system";
  const customStyle: Record<string, string> = {};
  if (settings && settings.primaryColor !== DEFAULT_PRIMARY) {
    customStyle["--primary"] = hexToHslTriplet(settings.primaryColor);
    customStyle["--on-primary"] = pickOnColor(settings.primaryColor);
  }
  if (settings && settings.secondaryColor !== DEFAULT_SECONDARY) {
    customStyle["--accent"] = hexToHslTriplet(settings.secondaryColor);
  }
  const hasCustom = Object.keys(customStyle).length > 0;

  return (
    <html
      lang="en"
      data-theme={theme === "system" ? undefined : theme}
      data-font={font === "system" ? undefined : font}
      data-reduced-motion={motion === "system" ? undefined : motion}
      style={hasCustom ? (customStyle as CSSProperties) : undefined}
    >
      <body>
        <a
          href="#main"
          className="absolute start-2 top-2 z-10 -translate-y-16 rounded-md bg-primary px-4 py-2 text-on-primary focus:translate-y-0"
        >
          {t("a11y.skipToContent")}
        </a>
        <AppHeader />
        <main id="main" className="mx-auto max-w-screen-2xl px-4 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
