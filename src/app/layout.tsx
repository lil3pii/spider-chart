import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/ui/AppHeader";
import { t } from "@/lib/i18n/t";
import "./globals.css";

export const metadata: Metadata = {
  title: t("app.name"),
  description: t("app.description"),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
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
