// Usage and cost dashboard contracts (Master Prompt section 17, REQ-USE-01..03). Actual provider
// usage and read-time estimates are always distinguishable; estimates never present as invoices.
import { z } from "zod";
import { idSchema, isoDateTimeSchema, localDateSchema, paginatedSchema, paginationQuerySchema } from "./common";
import { providerIdSchema } from "./providers";

export const usageOperationSchema = z.enum(["conversation", "extraction", "analysis", "repair"]);

export const usageRecordSchema = z.strictObject({
  id: idSchema,
  provider: providerIdSchema,
  modelId: z.string(),
  operation: usageOperationSchema,
  success: z.boolean(),
  errorClass: z.string().nullable(),
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  durationMs: z.number().int().nonnegative(),
  /** Actual reported cost, read-time estimate, or null when no pricing source exists. */
  cost: z.number().nullable(),
  costBasis: z.enum(["actual", "estimated", "none"]),
  currency: z.string().length(3).nullable(),
  /** Present on estimated costs: the source noted on the price table row used (transparency, REQ-USE-02). */
  priceSource: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});

export const usageQuerySchema = paginationQuerySchema.extend({
  /** Inclusive UTC dates (createdAt is a UTC instant). */
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
  provider: providerIdSchema.optional(),
  modelId: z.string().trim().min(1).max(200).optional(),
})
  .refine((value) => value.from === undefined || value.to === undefined || value.from <= value.to, {
    error: "`from` must not be after `to`", path: ["from"],
  })
  .refine(
    (value) =>
      value.from === undefined ||
      value.to === undefined ||
      (new Date(`${value.to}T00:00:00Z`).getTime() - new Date(`${value.from}T00:00:00Z`).getTime()) / 86_400_000 <= 366,
    { error: "The range must stay within 366 days", path: ["to"] },
  );

export const usageProviderSummarySchema = z.strictObject({
  provider: providerIdSchema,
  requests: z.number().int().nonnegative(),
  successfulRequests: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  costActual: z.number().nullable(),
  costEstimated: z.number().nullable(),
  currency: z.string().length(3).nullable(),
});

export const usageSummarySchema = z.strictObject({
  totalRequests: z.number().int().nonnegative(),
  successfulRequests: z.number().int().nonnegative(),
  failedRequests: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  costActual: z.number().nullable(),
  costEstimated: z.number().nullable(),
  currency: z.string().length(3).nullable(),
  byProvider: z.array(usageProviderSummarySchema),
});

export const usageRecordListSchema = paginatedSchema(usageRecordSchema);

export type UsageRecord = z.infer<typeof usageRecordSchema>;
export type UsageSummary = z.infer<typeof usageSummarySchema>;
export type UsageQuery = z.infer<typeof usageQuerySchema>;
export type UsageProviderSummary = z.infer<typeof usageProviderSummarySchema>;
