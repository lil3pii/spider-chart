"use client";
import { useState, type FormEvent } from "react";
import type { Field, FieldSchedule } from "@/contracts/fields";
import { Button } from "@/components/ui/Button";
import { SelectInput, TextArea, TextInput } from "@/components/ui/Field";
import { FormMessage } from "@/components/ui/FormMessage";
import { callApi, jsonInit } from "@/lib/client/api";
import { FIELD_PALETTE } from "@/lib/fields/palette";
import { buildTree, flattenTree, descendantIds } from "@/lib/fields/tree";
import { t } from "@/lib/i18n/t";
import { isAccessibleOnSurfaces, validHex } from "@/lib/theme/appearance";
import { difficultyCeiling } from "@/lib/scoring";

type Props =
  | { mode: "create"; fields: Field[]; parentId: string | null; onSaved: () => void; onCancel: () => void }
  | { mode: "edit"; fields: Field[]; field: Field; onSaved: () => void; onCancel: () => void };

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** Non-breaking spaces keep the indentation visible inside a native select. */
function indentedName(name: string, depth: number): string {
  return `${"\u00A0\u00A0".repeat(depth)}${name}`;
}
type DayKind = "none" | "expected" | "rest";

function dayKinds(schedule: FieldSchedule | null): Record<number, DayKind> {
  const kinds: Record<number, DayKind> = {};
  for (const day of schedule?.weekly ?? []) kinds[day.weekday] = day.kind;
  return kinds;
}

export function FieldForm(props: Props) {
  const editing = props.mode === "edit" ? props.field : null;
  const initialParent = props.mode === "create" ? props.parentId : null;
  const [difficulty, setDifficulty] = useState(editing?.difficulty ?? 5);
  const [color, setColor] = useState(editing?.color ?? FIELD_PALETTE[props.fields.length % FIELD_PALETTE.length] ?? FIELD_PALETTE[0]);
  const [customOpen, setCustomOpen] = useState(false);
  const [customColor, setCustomColor] = useState("");
  const [state, setState] = useState<"idle" | "pending" | "error">("idle");
  const [message, setMessage] = useState("");
  const kinds = dayKinds(editing?.schedule ?? null);

  const parentTitle = initialParent ? props.fields.find((f) => f.id === initialParent)?.name ?? "" : "";
  const title = editing ? t("form.edit.title") : initialParent ? t("form.createChild.title", { name: parentTitle }) : t("form.create.title");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => {
      const value = String(data.get(key) ?? "").trim();
      return value === "" ? null : value;
    };
    const number = (key: string) => {
      const value = String(data.get(key) ?? "").trim();
      return value === "" ? null : Number(value);
    };

    const weekly = WEEKDAYS.flatMap((day) => {
      const kind = String(data.get(`weekday-${day}`) ?? "none");
      return kind === "expected" || kind === "rest" ? [{ weekday: day, kind }] : [];
    });
    // Session plans have no editor yet (phase 4); keep any that already exist.
    const sessionPlans = editing?.schedule?.sessionPlans ?? [];
    const schedule = weekly.length > 0 || sessionPlans.length > 0 ? { weekly, sessionPlans } : null;

    const body = {
      name: String(data.get("name") ?? ""),
      description: text("description"),
      color,
      difficulty,
      importanceWeight: number("importanceWeight") ?? 1,
      selfWeight: number("selfWeight"),
      goalText: text("goalText"),
      schedule,
      ...(editing ? {} : { parentId: text("parentId") }),
    };

    setState("pending");
    const result = await callApi<Field>(editing ? `/api/v1/fields/${editing.id}` : "/api/v1/fields", jsonInit(editing ? "PATCH" : "POST", body));
    if (result.ok) {
      props.onSaved();
      return;
    }
    setMessage(result.fieldErrors[0]?.message ?? result.detail);
    setState("error");
  }

  // A field cannot be its own parent; the parent of an edited field is changed with the reorder endpoint instead.
  const blocked = editing ? new Set([editing.id, ...descendantIds(props.fields, editing.id)]) : new Set<string>();
  const parentOptions = flattenTree(buildTree(props.fields)).filter(({ field }) => !blocked.has(field.id));

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-lg border border-line bg-surface p-4" aria-labelledby="field-form-title">
      <h2 id="field-form-title" className="text-lg font-semibold">{title}</h2>

      <TextInput id="name" name="name" label={t("form.name")} defaultValue={editing?.name ?? ""} required maxLength={80} />
      <TextArea id="description" name="description" label={t("form.description")} defaultValue={editing?.description ?? ""} maxLength={500} />

      {!editing ? (
        <SelectInput id="parentId" name="parentId" label={t("form.parent")} defaultValue={initialParent ?? ""}>
          <option value="">{t("form.parent.none")}</option>
          {parentOptions.map(({ field, depth }) => (
            <option key={field.id} value={field.id}>
              {indentedName(field.name, depth)}
            </option>
          ))}
        </SelectInput>
      ) : null}

      <fieldset>
        <legend className="font-medium">{t("form.color")}</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {FIELD_PALETTE.map((hex) => (
            <label key={hex} className="relative">
              <input type="radio" name="color" value={hex} checked={color === hex} onChange={() => setColor(hex)} className="peer sr-only" />
              <span
                className="block h-11 w-11 rounded-md border-2 border-transparent peer-checked:border-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
                style={{ background: hex }}
              />
              <span className="sr-only">{hex}</span>
            </label>
          ))}
          {customOpen && validHex(customColor) && isAccessibleOnSurfaces(customColor.toLowerCase()) ? (
            <label className="relative">
              <input type="radio" name="color" value={customColor} checked={color === customColor.toLowerCase()} onChange={() => setColor(customColor.toLowerCase())} className="peer sr-only" />
              <span
                className="block h-11 w-11 rounded-md border-2 border-transparent peer-checked:border-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
                style={{ background: customColor.toLowerCase() }}
              />
              <span className="sr-only">{customColor}</span>
            </label>
          ) : null}
        </div>
        {/* Phase 8: a custom hex is allowed when it stays readable on both theme surfaces (WCAG 1.4.11). */}
        <div className="mt-2 max-w-xs">
          <TextInput
            id="color-custom"
            label={t("appearance.customColor")}
            hint={t("appearance.customColorHint")}
            value={customOpen ? customColor : ""}
            onChange={(event) => {
              setCustomOpen(true);
              setCustomColor(event.target.value);
              const candidate = event.target.value.toLowerCase();
              if (validHex(candidate) && isAccessibleOnSurfaces(candidate)) setColor(candidate);
            }}
            maxLength={7}
          />
          {customOpen && customColor !== "" && (!validHex(customColor) || !isAccessibleOnSurfaces(customColor.toLowerCase())) ? (
            <p className="mt-1 text-sm text-danger" role="alert">{t("appearance.customColorInvalid")}</p>
          ) : null}
        </div>
      </fieldset>

      <div>
        <label htmlFor="difficulty" className="block font-medium">
          {t("form.difficultyValue", { value: difficulty })}
        </label>
        <input
          id="difficulty"
          type="range"
          min={1}
          max={10}
          step={1}
          value={difficulty}
          onChange={(event) => setDifficulty(Number(event.target.value))}
          aria-describedby="difficulty-hint"
          className="mt-1 block h-11 w-full"
        />
        <p id="difficulty-hint" className="mt-1 text-sm text-fg-muted">
          {t("form.difficulty.hint", { ceiling: difficultyCeiling(difficulty).toFixed(1) })}
        </p>
      </div>

      <TextInput id="importanceWeight" name="importanceWeight" type="number" min={0.5} max={2} step={0.1} label={t("form.importance")} hint={t("form.importance.hint")} defaultValue={editing?.importanceWeight ?? 1} />
      <TextInput id="selfWeight" name="selfWeight" type="number" min={0} max={1} step={0.05} label={t("form.selfWeight")} hint={t("form.selfWeight.hint")} defaultValue={editing?.selfWeight ?? ""} />
      <TextArea id="goalText" name="goalText" label={t("form.goal")} hint={t("form.goal.hint")} defaultValue={editing?.goalText ?? ""} maxLength={1000} />

      <fieldset>
        <legend className="font-medium">{t("form.schedule")}</legend>
        <p className="text-sm text-fg-muted">{t("form.schedule.hint")}</p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {WEEKDAYS.map((day) => (
            <SelectInput key={day} id={`weekday-${day}`} name={`weekday-${day}`} label={t(`weekday.${day}` as const)} defaultValue={kinds[day] ?? "none"}>
              <option value="none">{t("form.schedule.none")}</option>
              <option value="expected">{t("form.schedule.expected")}</option>
              <option value="rest">{t("form.schedule.rest")}</option>
            </SelectInput>
          ))}
        </div>
      </fieldset>

      {state === "error" ? <FormMessage kind="error">{message || t("form.error")}</FormMessage> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={state === "pending"}>{state === "pending" ? t("form.saving") : t("form.save")}</Button>
        <Button variant="secondary" onClick={props.onCancel}>{t("form.cancel")}</Button>
      </div>
    </form>
  );
}
