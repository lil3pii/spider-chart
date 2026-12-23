// Scoring vocabulary and score-related contracts. Rules: docs/SCORING_RULES.md (scoring-v2).
// The model never supplies a stored number: it proposes an assessment; backend code computes the score.
import { z } from "zod";
import {
  confidenceSchema,
  difficultySchema,
  idSchema,
  isoDateTimeSchema,
  localDateSchema,
  paginationQuerySchema,
  scoreSchema,
} from "./common";

export const RULES_VERSION = "scoring-v2" as const;

export const completionSchema = z.enum(["complete", "partial", "missed", "unknown", "excused"]);
/** Only these ratios are valid; anything else is rejected rather than rounded. */
export const partialRatioSchema = z.union([z.literal(0.25), z.literal(0.5), z.literal(0.75)]);
export const excuseCategorySchema = z.enum(["illness", "injury", "emergency", "fatigue", "other"]);
/** Derived by the backend from schedule and commitments. Never chosen by the model. */
export const expectationSchema = z.enum(["scheduled", "committed", "planned_rest", "none"]);
export const scoreStatusSchema = z.enum([
  "proposed",
  "confirmed",
  "rejected",
  "flagged",
  "superseded",
  "excused",
]);

/** Categories that can excuse a scheduled miss (after user confirmation). Fatigue and other never excuse. */
export const EXCUSING_CATEGORIES = ["illness", "injury", "emergency"] as const;

// ---- Assessment (shared by AI proposals, manual logging and corrections) ----------------------

export const assessmentShape = {
  completion: completionSchema,
  partialRatio: partialRatioSchema.optional(),
  excuseCategory: excuseCategorySchema.optional(),
} as const;

type AssessmentLike = {
  completion: z.infer<typeof completionSchema>;
  partialRatio?: number | undefined;
  excuseCategory?: z.infer<typeof excuseCategorySchema> | undefined;
};

/** partialRatio is required with `partial` and forbidden otherwise. */
export const partialRatioRule = {
  check: (value: AssessmentLike) => (value.completion === "partial") === (value.partialRatio !== undefined),
  options: { error: "partialRatio is required for partial and forbidden otherwise", path: ["partialRatio"] },
};

/** excuseCategory is only meaningful with `missed` or `excused`. */
export const excuseCategoryRule = {
  check: (value: AssessmentLike) =>
    value.excuseCategory === undefined || value.completion === "missed" || value.completion === "excused",
  options: { error: "excuseCategory only applies to missed or excused", path: ["excuseCategory"] },
};

export const evidenceSchema = z.array(z.string().trim().min(1).max(300)).min(1).max(5);
export const reasoningSchema = z.string().trim().min(1).max(600);

// ---- Stored score entry (response) ------------------------------------------------------------

export const scoreEntrySchema = z.strictObject({
  id: idSchema,
  fieldId: idSchema,
  activityEventId: idSchema,
  localDate: localDateSchema,
  completion: completionSchema,
  partialRatio: partialRatioSchema.nullable(),
  expectation: expectationSchema,
  excuseCategory: excuseCategorySchema.nullable(),
  difficultyApplied: difficultySchema,
  /** null for excused entries and entries that carry no score. */
  computedScore: scoreSchema.nullable(),
  rulesVersion: z.string(),
  status: scoreStatusSchema,
  reasoning: z.string(),
  evidence: z.array(z.string()),
  confidence: confidenceSchema,
  supersedesId: idSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

// ---- Radar -----------------------------------------------------------------------------------

export const radarQuerySchema = z.object({
  parentId: idSchema.optional(),
  date: localDateSchema.optional(),
});

export const radarAxisSchema = z.strictObject({
  fieldId: idSchema,
  name: z.string(),
  color: z.string(),
  /** Value drawn on the axis. null = no data (rendered as a gap, never as zero). */
  rollupScore: scoreSchema.nullable(),
  /** The field's own trend, separate from the rollup. */
  selfTrendScore: scoreSchema.nullable(),
  confidence: confidenceSchema,
  stale: z.boolean(),
  hasChildren: z.boolean(),
  observationCount: z.number().int().nonnegative(),
  lastObservedOn: localDateSchema.nullable(),
  /** Weighted contribution of this field to its parent's rollup, in parent points. Null at top level. */
  contributionToParent: scoreSchema.nullable(),
  /** At least one participating source (own trend or a live child) is stale. */
  hasStaleContributor: z.boolean(),
  /** Every participating source is stale. */
  allContributorsStale: z.boolean(),
});

/** Breakdown of the parent whose subfields are drawn (null at top level). */
export const radarParentSchema = z.strictObject({
  fieldId: idSchema,
  name: z.string(),
  rollupScore: scoreSchema.nullable(),
  selfTrendScore: scoreSchema.nullable(),
  /** The parent's own share of its rollup, in points; adds up with the axes' contributions. */
  selfContribution: scoreSchema.nullable(),
  selfWeight: z.number().min(0).max(1),
});

export const radarResponseSchema = z.strictObject({
  date: localDateSchema,
  parentId: idSchema.nullable(),
  parent: radarParentSchema.nullable(),
  /** Top of the chart scale: 10 while there is room, higher only when every field is pinned at it. */
  scaleMax: z.number().positive(),
  /** The neutral baseline drawn in the middle of the chart (5 in scoring-v2). */
  baseline: z.number().min(0).max(10),
  /** Every drawn axis sits at the top of the current scale (the chart is waiting to grow). */
  scaleAtCeiling: z.boolean(),
  rulesVersion: z.string(),
  axes: z.array(radarAxisSchema),
});

// ---- Trend -----------------------------------------------------------------------------------

export const trendQuerySchema = z
  .object({
    from: localDateSchema,
    to: localDateSchema,
    granularity: z.enum(["day", "week", "month"]).default("day"),
  })
  .refine((value) => value.to >= value.from, { error: "`to` must not be before `from`", path: ["to"] })
  .refine((value) => (Date.parse(`${value.to}T00:00:00Z`) - Date.parse(`${value.from}T00:00:00Z`)) / 86_400_000 <= 366, {
    error: "The range must not exceed 366 days",
    path: ["to"],
  });

export const trendPointSchema = z.strictObject({
  localDate: localDateSchema,
  trendScore: scoreSchema,
  /** The day's own observation; null when no entry exists that day. */
  dailyScore: scoreSchema.nullable(),
  confidence: confidenceSchema,
});

export const trendResponseSchema = z.strictObject({
  fieldId: idSchema,
  granularity: z.enum(["day", "week", "month"]),
  /** Days without an observation are absent from this array (gap, not zero). */
  points: z.array(trendPointSchema),
  settingsChanges: z.array(
    z.strictObject({
      localDate: localDateSchema,
      kind: z.enum(["difficulty", "goal", "importance", "schedule"]),
    }),
  ),
});

// ---- Manual logging (same scoring core as the AI path; entries are created as confirmed) ------

export const manualAssessmentSchema = z
  .strictObject({
    fieldId: idSchema,
    ...assessmentShape,
    note: z.string().trim().max(300).optional(),
  })
  .refine(partialRatioRule.check, partialRatioRule.options)
  .refine(excuseCategoryRule.check, excuseCategoryRule.options);

export const manualActivityRequestSchema = z.strictObject({
  localDate: localDateSchema,
  description: z.string().trim().min(1).max(300),
  items: z.array(manualAssessmentSchema).min(1).max(20),
});

export const skippedReasonSchema = z.enum(["unknown", "no_expectation", "planned_rest"]);

export const activityResultSchema = z.strictObject({
  activityEventId: idSchema,
  entries: z.array(scoreEntrySchema),
  affectedFieldIds: z.array(idSchema),
  /** Items that produced no entry, with the reason (nothing was expected, rest day, or not stated). */
  skipped: z.array(z.strictObject({ fieldId: idSchema, reason: skippedReasonSchema })),
});

// ---- Correction and review ---------------------------------------------------------------------

export const correctScoreRequestSchema = z
  .strictObject({
    ...assessmentShape,
    reason: z.string().trim().min(1).max(500),
  })
  .refine(partialRatioRule.check, partialRatioRule.options)
  .refine(excuseCategoryRule.check, excuseCategoryRule.options);

export const scoreActionRequestSchema = z.strictObject({
  reason: z.string().trim().max(500).optional(),
});

export const listEntriesQuerySchema = paginationQuerySchema.extend({
  status: scoreStatusSchema.optional(),
});

export type ActivityResult = z.infer<typeof activityResultSchema>;
export type Completion = z.infer<typeof completionSchema>;
export type PartialRatio = z.infer<typeof partialRatioSchema>;
export type ExcuseCategory = z.infer<typeof excuseCategorySchema>;
export type Expectation = z.infer<typeof expectationSchema>;
export type ScoreStatus = z.infer<typeof scoreStatusSchema>;
export type ScoreEntry = z.infer<typeof scoreEntrySchema>;
export type RadarAxis = z.infer<typeof radarAxisSchema>;
export type RadarResponse = z.infer<typeof radarResponseSchema>;
export type TrendResponse = z.infer<typeof trendResponseSchema>;
export type ManualActivityRequest = z.infer<typeof manualActivityRequestSchema>;
export type CorrectScoreRequest = z.infer<typeof correctScoreRequestSchema>;

// ---- Trace: why a score is what it is (REQ-DB-02) ---------------------------------------------------
export const scoreTraceSchema = z.strictObject({
  entry: scoreEntrySchema,
  /** The score recomputed from the stored row alone (assessment, difficulty used, rules version). */
  recomputedScore: scoreSchema.nullable(),
  scoreMatches: z.boolean(),
  activity: z.strictObject({ id: idSchema, description: z.string(), source: z.enum(["ai", "manual"]), localDate: localDateSchema }),
  /** The chat message the activity came from; null for manual entries or a deleted conversation. */
  message: z.strictObject({ id: idSchema, content: z.string(), createdAt: isoDateTimeSchema }).nullable(),
  /** Earlier versions of this entry, newest first. */
  supersedes: z.array(idSchema),
});

export type ScoreTrace = z.infer<typeof scoreTraceSchema>;
