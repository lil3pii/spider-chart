// Profile, settings, notes and usage contracts (Master Prompt sections 8, 13, 15, 17).
import { z } from "zod";
import {
  colorSchema,
  idSchema,
  isoDateTimeSchema,
  localDateSchema,
  paginatedSchema,
  paginationQuerySchema,
} from "./common";
import { providerIdSchema } from "./providers";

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

export const settingsSchema = z.strictObject({
  theme: z.enum(["light", "dark", "system"]),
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

// ---- Usage -------------------------------------------------------------------------------------

export const usageOperationSchema = z.enum(["conversation", "extraction", "analysis", "repair"]);
export const costBasisSchema = z.enum(["actual", "estimated", "none"]);

export const usageQuerySchema = paginationQuerySchema
  .extend({
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
    provider: providerIdSchema.optional(),
    modelId: z.string().max(200).optional(),
  })
  .refine((value) => !value.from || !value.to || value.to >= value.from, {
    error: "`to` must not be before `from`",
    path: ["to"],
  });

export const usageRecordSchema = z.strictObject({
  id: idSchema,
  createdAt: isoDateTimeSchema,
  provider: providerIdSchema,
  modelId: z.string(),
  operation: usageOperationSchema,
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  success: z.boolean(),
  errorClass: z.string().nullable(),
  durationMs: z.number().int().nonnegative(),
  /** Currency amount; null when no price is known. */
  cost: z.number().nonnegative().nullable(),
  costBasis: costBasisSchema,
  currency: z.string().length(3).nullable(),
});

export const usageSummarySchema = z.strictObject({
  from: localDateSchema.nullable(),
  to: localDateSchema.nullable(),
  requestCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  totalCostActual: z.number().nonnegative(),
  totalCostEstimated: z.number().nonnegative(),
  currency: z.string().length(3).nullable(),
  groups: z.array(
    z.strictObject({
      provider: providerIdSchema,
      modelId: z.string(),
      requestCount: z.number().int().nonnegative(),
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      costEstimated: z.number().nonnegative(),
    }),
  ),
});

export const usageRecordListSchema = paginatedSchema(usageRecordSchema);

export type Profile = z.infer<typeof profileSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Note = z.infer<typeof noteSchema>;
export type UsageRecord = z.infer<typeof usageRecordSchema>;
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;
export type UpdateSettingsRequest = z.infer<typeof updateSettingsRequestSchema>;

export const noteListSchema = paginatedSchema(noteSchema);
