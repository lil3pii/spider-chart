"use client";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type FormEvent } from "react";
import type { Settings, UpdateSettingsRequest } from "@/contracts/account";
import { ThemePicker } from "@/components/settings/ThemePicker";
import { TickStylePicker } from "@/components/settings/TickStylePicker";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { FIELD_PALETTE } from "@/lib/fields/palette";
import { t } from "@/lib/i18n/t";
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, hexToHslTriplet, isAccessibleOnSurfaces, pickOnColor, validHex } from "@/lib/theme/appearance";

type Props = { settings: Settings };

const COLOR_CHOICES = [...FIELD_PALETTE] as const;

function ColorPicker({
  id,
  label,
  value,
  custom,
  onCustom,
  onPick,
}: {
  id: string;
  label: string;
  value: string;
  custom: string;
  onCustom: (hex: string) => void;
  onPick: (hex: string) => void;
}) {
  const invalid = custom !== "" && (!validHex(custom) || !isAccessibleOnSurfaces(custom.toLowerCase()));
  return (
    <fieldset>
      <legend className="font-medium">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {COLOR_CHOICES.map((hex) => (
          <label key={hex} className="relative">
            <input type="radio" name={id} value={hex} checked={value === hex} onChange={() => onPick(hex)} className="peer sr-only" />
            <span
              className="block h-11 w-11 rounded-md border-2 border-transparent peer-checked:border-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
              style={{ background: hex }}
            />
            <span className="sr-only">{hex}</span>
          </label>
        ))}
        {/* The stored default only appears while it is the active value. */}
        {(value === DEFAULT_PRIMARY || value === DEFAULT_SECONDARY) && !COLOR_CHOICES.includes(value as (typeof COLOR_CHOICES)[number]) ? (
          <label className="relative">
            <input type="radio" name={id} value={value} checked onChange={() => onPick(value)} className="peer sr-only" />
            <span className="block h-11 w-11 rounded-md border-2 border-fg" style={{ background: value }} />
            <span className="sr-only">{value}</span>
          </label>
        ) : null}
      </div>
      <div className="mt-2 max-w-xs">
        <TextInput
          id={`${id}-custom`}
          label={t("appearance.customColor")}
          hint={t("appearance.customColorHint")}
          value={custom}
          onChange={(event) => onCustom(event.target.value)}
          maxLength={7}
          aria-invalid={invalid || undefined}
        />
        {invalid ? (
          <p className="mt-1 text-sm text-danger" role="alert">{t("appearance.customColorInvalid")}</p>
        ) : null}
      </div>
    </fieldset>
  );
}

/** Phase 8 appearance form: theme, colors, font and motion, persisted through PATCH /api/v1/settings. */
export function AppearanceSettings({ settings }: Props) {
  const router = useRouter();
  const [themeId, setThemeId] = useState<Settings["themeId"]>(settings.themeId);
  const [theme, setTheme] = useState(settings.theme);
  const [primary, setPrimary] = useState(settings.primaryColor);
  const [secondary, setSecondary] = useState(settings.secondaryColor);
  const [fontFamily, setFontFamily] = useState(settings.fontFamily);
  const [reducedMotion, setReducedMotion] = useState(settings.reducedMotion);
  const [tickStyle, setTickStyle] = useState(settings.taskTickStyle);
  const [heartColor, setHeartColor] = useState(settings.taskHeartColor);
  const [primaryCustom, setPrimaryCustom] = useState("");
  const [secondaryCustom, setSecondaryCustom] = useState("");
  const [state, setState] = useState<"idle" | "pending" | "saved" | "error">("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body: UpdateSettingsRequest = {
      themeId,
      theme,
      primaryColor: primary,
      secondaryColor: secondary,
      fontFamily,
      reducedMotion,
      taskTickStyle: tickStyle,
      taskHeartColor: heartColor,
    };
    setState("pending");
    const result = await callApi<Settings>("/api/v1/settings", jsonInit("PATCH", body));
    if (result.ok) {
      setState("saved");
      // The layout applies the settings server-side; a refresh re-renders with the new attributes.
      router.refresh();
      return;
    }
    setState("error");
  }

  const inputInvalid =
    !(primary === DEFAULT_PRIMARY || (validHex(primary) && isAccessibleOnSurfaces(primary.toLowerCase()))) ||
    !(secondary === DEFAULT_SECONDARY || (validHex(secondary) && isAccessibleOnSurfaces(secondary.toLowerCase()))) ||
    !validHex(heartColor);

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-lg border border-line bg-surface p-4" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" className="text-lg font-semibold">{t("settings.appearance")}</h2>
      <p className="text-sm text-fg-muted">{t("appearance.intro")}</p>

      <h3 className="text-sm font-semibold uppercase tracking-wider text-fg-faint">{t("themes.title")}</h3>
      <ThemePicker value={themeId} onChange={setThemeId} disabled={state === "pending"} />

      <h3 className="text-sm font-semibold uppercase tracking-wider text-fg-faint">{t("appearance.mode")}</h3>
      <SelectInput id="appearance-theme" label={t("appearance.theme")} value={theme} onChange={(event) => setTheme(event.target.value as Settings["theme"])}>
        <option value="system">{t("appearance.theme.system")}</option>
        <option value="light">{t("appearance.theme.light")}</option>
        <option value="dark">{t("appearance.theme.dark")}</option>
      </SelectInput>

      <ColorPicker
        id="appearance-primary"
        label={t("appearance.primary")}
        value={primary}
        custom={primaryCustom}
        onCustom={(hex) => {
          setPrimaryCustom(hex);
          if (validHex(hex) && isAccessibleOnSurfaces(hex.toLowerCase())) setPrimary(hex.toLowerCase());
        }}
        onPick={(hex) => setPrimary(hex)}
      />
      <ColorPicker
        id="appearance-secondary"
        label={t("appearance.secondary")}
        value={secondary}
        custom={secondaryCustom}
        onCustom={(hex) => {
          setSecondaryCustom(hex);
          if (validHex(hex) && isAccessibleOnSurfaces(hex.toLowerCase())) setSecondary(hex.toLowerCase());
        }}
        onPick={(hex) => setSecondary(hex)}
      />

      <SelectInput id="appearance-font" label={t("appearance.font")} value={fontFamily} onChange={(event) => setFontFamily(event.target.value as Settings["fontFamily"])}>
        <option value="system">{t("appearance.font.system")}</option>
        <option value="sans">{t("appearance.font.sans")}</option>
        <option value="serif">{t("appearance.font.serif")}</option>
        <option value="mono">{t("appearance.font.mono")}</option>
      </SelectInput>

      <SelectInput
        id="appearance-motion"
        label={t("appearance.reducedMotion")}
        value={reducedMotion}
        onChange={(event) => setReducedMotion(event.target.value as Settings["reducedMotion"])}
      >
        <option value="system">{t("appearance.reducedMotion.system")}</option>
        <option value="on">{t("appearance.reducedMotion.on")}</option>
        <option value="off">{t("appearance.reducedMotion.off")}</option>
      </SelectInput>

      <div className="space-y-2 border-t border-line-soft pt-4" data-testid="tick-style-section">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-fg-faint">{t("tasks.tickStyle.title")}</h3>
        <p className="text-sm text-fg-muted">{t("tasks.tickStyle.intro")}</p>
        <TickStylePicker
          value={tickStyle}
          onChange={setTickStyle}
          heartColor={heartColor}
          onHeartColor={setHeartColor}
          disabled={state === "pending"}
        />
      </div>

      {/* Live preview with the exact token pipeline the layout uses (HSL triplets, derived text color). */}
      <div
        className="rounded-lg border border-line p-4"
        style={
          {
            "--primary": hexToHslTriplet(primary.toLowerCase()),
            "--on-primary": hexToHslTriplet(pickOnColor(primary.toLowerCase())),
            "--accent": hexToHslTriplet(secondary.toLowerCase()),
          } as CSSProperties
        }
        aria-hidden="true"
      >
        <p className="text-sm font-medium">{t("appearance.preview")}</p>
        <button type="button" tabIndex={-1} className="mt-2 inline-flex items-center rounded-md bg-primary px-3 py-2 text-on-primary">{t("appearance.preview.primaryButton")}</button>
        <p className="mt-2 text-sm" style={{ color: "hsl(var(--accent))" }}>{t("appearance.preview.accentText")}</p>
      </div>

      {state === "saved" ? <FormMessage kind="success">{t("appearance.saved")}</FormMessage> : null}
      {state === "error" ? <FormMessage kind="error">{t("appearance.error")}</FormMessage> : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={state === "pending" || inputInvalid}>{state === "pending" ? t("appearance.saving") : t("appearance.save")}</Button>
      </div>
    </form>
  );
}
