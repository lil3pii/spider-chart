"use client";
// Settings control for the daily-task tick mark: one card per style with a live vector preview, plus the
// heart colour (swatches + a custom hex field). The previews reuse the exact glyphs and skins the tasks
// window uses (TickGlyphs.tsx + the "Tick mark styles" rules in globals.css), so what is picked here is
// what lands on the box.
import { useState, type CSSProperties } from "react";
import { TASK_TICK_STYLES, type TaskTickStyle } from "@/contracts/account";
import { TickGlyph } from "@/components/tasks/TickGlyphs";
import { TextInput } from "@/components/ui/Field";
import { validHex } from "@/lib/theme/appearance";
import { t } from "@/lib/i18n/t";

/** Curated heart colours; any other #RRGGBB can be typed in the field below. */
const HEART_COLORS = ["#f43f5e", "#ec4899", "#a855f7", "#ef4444", "#f97316", "#facc15"] as const;

type Props = {
  value: TaskTickStyle;
  onChange: (style: TaskTickStyle) => void;
  heartColor: string;
  onHeartColor: (hex: string) => void;
  disabled?: boolean;
};

export function TickStylePicker({ value, onChange, heartColor, onHeartColor, disabled = false }: Props) {
  const normalized = heartColor.toLowerCase();
  const [custom, setCustom] = useState(() => (HEART_COLORS.includes(normalized as (typeof HEART_COLORS)[number]) ? "" : normalized));
  const customInvalid = custom !== "" && !validHex(custom);

  return (
    <div className="space-y-3">
      <div
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        role="radiogroup"
        aria-label={t("tasks.tickStyle.title")}
        style={{ "--tick-heart": heartColor } as CSSProperties}
      >
        {TASK_TICK_STYLES.map((id) => {
          const selected = value === id;
          return (
            <label
              key={id}
              data-tick={id}
              data-selected={selected}
              className="tick-option"
            >
              <input
                type="radio"
                name="taskTickStyle"
                value={id}
                checked={selected}
                onChange={() => onChange(id)}
                disabled={disabled}
                className="peer sr-only"
              />
              <span className="tick-preview" aria-hidden="true">
                <TickGlyph style={id} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{t(`tasks.tickStyle.${id}Name`)}</span>
                <span className="block text-xs leading-snug text-fg-muted">{t(`tasks.tickStyle.${id}`)}</span>
              </span>
            </label>
          );
        })}
      </div>

      <fieldset>
        <legend className="text-sm font-medium">{t("tasks.tickStyle.heartColor")}</legend>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {HEART_COLORS.map((hex) => (
            <label key={hex} className="relative">
              <input
                type="radio"
                name="taskHeartColor"
                value={hex}
                checked={normalized === hex}
                onChange={() => onHeartColor(hex)}
                disabled={disabled}
                className="peer sr-only"
              />
              <span
                className="tick-heart-swatch peer-checked:ring-2 peer-checked:ring-fg peer-checked:ring-offset-2 peer-checked:ring-offset-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
                style={{ background: hex }}
              >
                <TickGlyph style="heart" />
              </span>
              <span className="sr-only">{hex}</span>
            </label>
          ))}
        </div>
        <div className="mt-2 max-w-xs">
          <TextInput
            id="task-heart-color"
            label={t("tasks.tickStyle.heartCustom")}
            hint={t("tasks.tickStyle.heartColorHint")}
            value={custom}
            onChange={(event) => {
              const next = event.target.value;
              setCustom(next);
              if (validHex(next)) onHeartColor(next.toLowerCase());
            }}
            maxLength={7}
            placeholder={heartColor}
            aria-invalid={customInvalid || undefined}
          />
          {customInvalid ? (
            <p className="mt-1 text-sm text-danger" role="alert">{t("tasks.tickStyle.heartInvalid")}</p>
          ) : null}
        </div>
      </fieldset>
    </div>
  );
}
