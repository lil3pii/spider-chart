"use client";
import { t } from "@/lib/i18n/t";

export type ThemeId = "aurora" | "ember" | "mist" | "nebula" | "sakura" | "coast" | "cosmos";

const THEMES: { id: ThemeId; mode: "dark" | "light"; swatches: string[] }[] = [
  { id: "aurora", mode: "dark", swatches: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--primary-500", "--tertiary"] },
  { id: "ember", mode: "dark", swatches: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--primary-500", "--tertiary"] },
  { id: "mist", mode: "light", swatches: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--primary-500", "--tertiary"] },
  { id: "nebula", mode: "dark", swatches: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--primary-500", "--tertiary"] },
  { id: "sakura", mode: "dark", swatches: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--primary-500", "--tertiary"] },
  { id: "coast", mode: "dark", swatches: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--primary-500", "--tertiary"] },
  { id: "cosmos", mode: "dark", swatches: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6", "--primary-500", "--tertiary"] },
];

type Props = { value: ThemeId; onChange: (themeId: ThemeId) => void; disabled?: boolean };

/**
 * Theme identity picker (Phase 10A, extended with Nebula / Sakura / Coast / Cosmos). One card per theme,
 * previewed in its signature mode with the real token palette — each card carries its own
 * `data-theme`, so the swatches and the sample controls are painted by that theme's actual tokens
 * rather than a hard-coded approximation.
 */
export function ThemePicker({ value, onChange, disabled = false }: Props) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label={t("themes.title")}>
      {THEMES.map((theme) => {
        const selected = value === theme.id;
        return (
          <div
            key={theme.id}
            data-theme={theme.id}
            data-mode={theme.mode}
            className={`panel-edge lift relative rounded-lg border p-3 ${selected ? "border-primary" : "border-line-soft"}`}
            style={selected ? { boxShadow: "var(--glow-primary), var(--shadow-card)" } : undefined}
          >
            {selected ? (
              <span className="absolute end-3 top-3 rounded-full px-2.5 py-1 text-[10.5px] font-medium uppercase tracking-wider" style={{ background: "var(--primary)", color: "var(--on-primary)" }}>
                {t("themes.selected")}
              </span>
            ) : null}
            <h3 className="font-display text-[15px]" style={{ color: "var(--text)" }}>{t(`themes.${theme.id}Name` as const)}</h3>
            <p className="mt-1 text-[12.5px]" style={{ color: "var(--text-muted)" }}>{t(`themes.${theme.id}` as const)}</p>
            <div className="mt-2 grid grid-cols-8 gap-1.5" aria-hidden="true">
              {theme.swatches.map((token) => (
                <i key={token} className="block h-5 rounded-md border" style={{ background: `hsl(var(${token}))`, borderColor: "hsl(var(--border) / 0.6)" }} />
              ))}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2" aria-hidden="true">
              <span className="rounded-md px-3 py-2 text-[12.5px] font-medium" style={{ background: "var(--primary)", color: "var(--on-primary)", boxShadow: "var(--glow-primary)" }}>
                {t("appearance.preview.primaryButton")}
              </span>
              <span className="rounded-full px-2.5 py-1 text-[11px]" style={{ color: "var(--success)", background: "color-mix(in oklab, var(--success) 13%, transparent)" }}>
                {t("usage.basis.actual")}
              </span>
              <span className="rounded-full px-2.5 py-1 text-[11px]" style={{ color: "var(--warning)", background: "color-mix(in oklab, var(--warning) 13%, transparent)" }}>
                {t("usage.basis.estimated")}
              </span>
              <input readOnly value="Input" className="min-w-20 rounded-md px-2.5 py-2 text-[12.5px]" style={{ border: "1px solid hsl(var(--border))", background: "var(--surface-solid)", color: "var(--text)" }} />
            </div>
            <div className="mt-2.5 h-2.5 rounded-full" style={{ background: "var(--grad-score)" }} aria-hidden="true" />
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm" style={{ color: "var(--text)" }}>
              <input
                type="radio"
                name="themeId"
                value={theme.id}
                checked={selected}
                onChange={() => onChange(theme.id)}
                disabled={disabled}
                className="accent-[hsl(var(--primary))]"
              />
              {t("themes.select", { theme: t(`themes.${theme.id}Name` as const) })}
            </label>
          </div>
        );
      })}
    </div>
  );
}
