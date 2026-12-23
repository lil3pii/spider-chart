// Profile, settings and notes contracts (Master Prompt sections 8, 13, 15). Usage contracts live in ./usage.
import { z } from "zod";
import {
  colorSchema,
  idSchema,
  isoDateTimeSchema,
  localDateSchema,
  paginatedSchema,
} from "./common";

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const longText = z.string().trim().max(2000).nullable();

export const profileSchema = z.strictObject({
  displayName: z.string().max(80).nullable(),
  /** BCP 47 tag. Drives the language of AI replies; default for the owner is "fa". */
  preferredLanguage: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/),
  timezone: z.string().refine(isValidTimeZone, { error: "Unknown IANA time zone" }),
  aboutMe: longText,
  mainPurpose: longText,
  shortTermGoals: longText,
  longTermGoals: longText,
  habitsToStrengthen: longText,
  areasToChange: longText,
  feedbackStyle: z.enum(["direct", "balanced", "gentle"]),
  updatedAt: isoDateTimeSchema,
});

export const updateProfileRequestSchema = profileSchema
  .omit({ updatedAt: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { error: "At least one property is required" });

/**
 * Daily-task tick marks (appearance). `check` is the classic stroke; the others are drawn glyphs that
 * land on the task box when a task is ticked. `slash` cuts the whole row in half instead of a glyph.
 */
export const TASK_TICK_STYLES = ["check", "popcorn", "heart", "bat", "spider", "slash", "bomb"] as const;
export type TaskTickStyle = (typeof TASK_TICK_STYLES)[number];

export const settingsSchema = z.strictObject({
  theme: z.enum(["light", "dark", "system"]),
  /**
   * Visual identity (Phase 10A). Each identity owns a coordinated Dark and Light system: Aurora
   * (default), Ember, Mist, plus Nebula, Sakura and Coast — deliberately separate palettes rather
   * than one hue rotated. Cosmos is the deep-space identity whose chart is ringed by a galaxy.
   */
  themeId: z.enum(["aurora", "ember", "mist", "nebula", "sakura", "coast", "cosmos"]),
  /** What lands on the box when a daily task is ticked. */
  taskTickStyle: z.enum(TASK_TICK_STYLES),
  /** Colour of the heart tick (also tints its box glow). */
  taskHeartColor: colorSchema,
  /** Null until the guided tour is finished or dismissed; then the moment it happened. */
  tourCompletedAt: isoDateTimeSchema.nullable(),
  primaryColor: colorSchema,
  secondaryColor: colorSchema,
  /** Keys map to licensed font stacks defined in Phase 8. */
  fontFamily: z.enum(["system", "sans", "serif", "mono"]),
  reducedMotion: z.enum(["system", "on", "off"]),
  /** MVP supports only explicit confirmation (decision D-12). */
  confirmPolicy: z.enum(["ask_always"]),
  updatedAt: isoDateTimeSchema,
});

export const updateSettingsRequestSchema = settingsSchema
  .omit({ updatedAt: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { error: "At least one property is required" });

// ---- Notes -------------------------------------------------------------------------------------

export const noteSchema = z.strictObject({
  id: idSchema,
  fieldId: idSchema.nullable(),
  localDate: localDateSchema,
  body: z.string().min(1).max(2000),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const createNoteRequestSchema = z.strictObject({
  localDate: localDateSchema,
  body: z.string().trim().min(1).max(2000),
});

export const updateNoteRequestSchema = z
  .strictObject({
    localDate: localDateSchema.optional(),
    body: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { error: "At least one property is required" });


export type Profile = z.infer<typeof profileSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Note = z.infer<typeof noteSchema>;
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;
export type UpdateSettingsRequest = z.infer<typeof updateSettingsRequestSchema>;

export const noteListSchema = paginatedSchema(noteSchema);