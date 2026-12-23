import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { Inter, Space_Grotesk, Vazirmatn } from "next/font/google";
import { AppHeader } from "@/components/ui/AppHeader";
import { GitHubFooter } from "@/components/ui/GitHubFooter";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { getSettings } from "@/lib/services/profile";
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, hexToHslTriplet, pickOnColor } from "@/lib/theme/appearance";
import "./globals.css";

// Self-hosted at build time (no runtime font requests). Inter carries the English interface,
// Space Grotesk the display type, Vazirmatn the Persian conversation; Inter's missing glyphs
// fall through to Vazirmatn automatically (see --font-body in globals.css).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" });
const vazirmatn = Vazirmatn({ subsets: ["arabic"], variable: "--font-vazirmatn", display: "swap" });

export const metadata: Metadata = {
  title: t("app.name"),
  description: t("app.description"),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Theme identity and appearance mode come from the signed-in user's settings; public pages
  // render the product default (Aurora Dark). "system" is resolved to dark/light pre-paint
  // by the tiny inline script below, so the server guess never causes a visible flash.
  const user = await getSessionUser();
  const settings = user ? await getSettings(user.id) : null;
  const themeId = settings?.themeId ?? "aurora";
  const modePref = settings?.theme ?? "system";
  const mode = modePref === "system" ? "dark" : modePref;
  const font = settings?.fontFamily ?? "system";
  const motion = settings?.reducedMotion ?? "system";
  const customStyle: Record<string, string> = {};
  if (settings && settings.primaryColor !== DEFAULT_PRIMARY) {
    customStyle["--primary"] = hexToHslTriplet(settings.primaryColor);
    customStyle["--primary-deep"] = hexToHslTriplet(settings.primaryColor);
    // Triplet like the theme tokens: every consumer reads it through hsl(var(--on-primary)).
    customStyle["--on-primary"] = hexToHslTriplet(pickOnColor(settings.primaryColor));
  }
  if (settings && settings.secondaryColor !== DEFAULT_SECONDARY) {
    customStyle["--secondary"] = hexToHslTriplet(settings.secondaryColor);
    customStyle["--accent"] = hexToHslTriplet(settings.secondaryColor);
  }
  const hasCustom = Object.keys(customStyle).length > 0;
  const systemResolve = `(function(){var r=document.documentElement;if(r.dataset.modePref==="system"){var m=window.matchMedia("(prefers-color-scheme: dark)");var set=function(){r.dataset.mode=m.matches?"dark":"light"};set();m.addEventListener?(m.addEventListener("change",set),window.addEventListener("pagehide",function(){m.removeEventListener("change",set)}, {once:true})):m.addListener(set)}})();`;

  return (
    <html
      lang="en"
      data-theme={themeId}
      data-mode={mode}
      data-mode-pref={modePref}
      data-font={font === "system" ? undefined : font}
      data-reduced-motion={motion === "system" ? undefined : motion}
      className={`${inter.variable} ${spaceGrotesk.variable} ${vazirmatn.variable}`}
      style={hasCustom ? (customStyle as CSSProperties) : undefined}
      suppressHydrationWarning
    >
      <head>{modePref === "system" ? <script dangerouslySetInnerHTML={{ __html: systemResolve }} /> : null}</head>
      <body>
        <div className="ambient" aria-hidden="true">
          <div className="layer l1" />
          <div className="layer l2" />
          <div className="layer l3" />
          <svg className="orbits" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
            <circle cx="500" cy="500" r="220" />
            <circle cx="500" cy="500" r="320" />
            <circle cx="500" cy="500" r="430" />
            <circle className="node" cx="720" cy="330" r="3" />
            <circle className="node" cx="300" cy="640" r="2.5" />
            <circle className="node" cx="610" cy="780" r="2" />
          </svg>
          <div className="stars" />
          <div className="grain" />
        </div>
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
        <GitHubFooter />
      </body>
    </html>
  );
}
