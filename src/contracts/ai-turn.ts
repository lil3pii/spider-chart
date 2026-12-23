// Fixed, versioned internal AI response format (Master Prompt section 5.2).
// Key names are the camelCase equivalents of the section 5.2 names (decision D-18).
// Validation rules: every field id must belong to the requesting user (checked by the orchestrator),
// unknown keys are rejected (strict objects), and no number the model sends is ever stored as a score.
import { z } from "zod";
import { idSchema, localDateSchema, confidenceSchema } from "./common";
import {
  assessmentShape,
  evidenceSchema,
  excuseCategoryRule,
  partialRatioRule,
  reasoningSchema,
} from "./scoring";

export const AI_TURN_SCHEMA_VERSION = "ai-turn.v1" as const;

/** Normalized key identifying one real-world activity inside a turn, e.g. "gym-session". */
export const activityKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lowercase letters, digits and hyphens");

export const detectedActivitySchema = z.strictObject({
  key: activityKeySchema,
  description: z.string().trim().min(1).max(300),
  /** Only when the user referred to a day other than today; the backend resolves relative dates. */
  localDate: localDateSchema.optional(),
});

/** Links a subfield to the same real activity as its parent; does not create a second activity. */
export const subfieldEventSchema = z.strictObject({
  activityKey: activityKeySchema,
  parentFieldId: idSchema,
  fieldId: idSchema,
  summary: z.string().trim().min(1).max(300),
});

/** An assessment proposal. It carries a categorical assessment, never a numeric score (decision D-07). */
export const proposedScoreSchema = z
  .strictObject({
    fieldId: idSchema,
    activityKey: activityKeySchema,
    /**
     * The day THIS assessment belongs to. Each proposed score carries its own date (the activity-level date
     * cannot express "yesterday's gym was skipped, today's gym happened"), and the backend resolves it.
     */
    localDate: localDateSchema.optional(),
    ...assessmentShape,
    evidence: evidenceSchema,
    reasoning: reasoningSchema,
    confidence: confidenceSchema,
  })
  .refine(partialRatioRule.check, partialRatioRule.options)
  .refine(excuseCategoryRule.check, excuseCategoryRule.options);

export const missingInformationSchema = z.strictObject({
  fieldId: idSchema.nullable(),
  question: z.string().trim().min(1).max(300),
});

export const noteSuggestionSchema = z.strictObject({
  fieldId: idSchema.nullable(),
  body: z.string().trim().min(1).max(1000),
});

/** The six memory categories of Master Prompt section 11. */
export const memoryCategorySchema = z.enum([
  "profile",
  "goal",
  "conversation",
  "activity",
  "long_term_summary",
  "field_history",
]);

/** The model may only suggest these; the others are written by application code. */
export const memoryCandidateCategorySchema = z.enum(["profile", "goal", "long_term_summary"]);

export const memoryCandidateSchema = z.strictObject({
  category: memoryCandidateCategorySchema,
  content: z.string().trim().min(1).max(500),
  evidence: z.string().trim().min(1).max(300),
});

export const aiWarningCodeSchema = z.enum([
  "ambiguous_message",
  "field_not_found",
  "date_unclear",
  "insufficient_information",
  "conflicting_information",
  "other",
]);

export const aiWarningSchema = z.strictObject({
  code: aiWarningCodeSchema,
  message: z.string().trim().min(1).max(300),
});

export const aiTurnResultV1Schema = z.strictObject({
  schemaVersion: z.literal(AI_TURN_SCHEMA_VERSION),
  /** Shown to the user, written in the profile's preferred language. */
  reply: z.string().trim().min(1).max(4000),
  detectedActivities: z.array(detectedActivitySchema).max(20),
  affectedFieldIds: z.array(idSchema).max(50),
  subfieldEvents: z.array(subfieldEventSchema).max(50),
  proposedScores: z.array(proposedScoreSchema).max(50),
  missingInformation: z.array(missingInformationSchema).max(10),
  /**
   * Advisory. The backend computes the final value from the user's confirmation policy;
   * the model can make confirmation stricter but never skip it.
   */
  requiresConfirmation: z.boolean(),
  notesSuggestions: z.array(noteSuggestionSchema).max(10),
  memoryCandidates: z.array(memoryCandidateSchema).max(10),
  warnings: z.array(aiWarningSchema).max(10),
});

export type AiTurnResultV1 = z.infer<typeof aiTurnResultV1Schema>;
export type ProposedScore = z.infer<typeof proposedScoreSchema>;

/**
 * All field ids the model referenced. The orchestrator checks each against the user's own fields and
 * drops proposals that reference unknown ids (REQ-AIC-02, threat T5).
 */
export function collectReferencedFieldIds(result: AiTurnResultV1): string[] {
  const ids = new Set<string>(result.affectedFieldIds);
  for (const event of result.subfieldEvents) {
    ids.add(event.parentFieldId);
    ids.add(event.fieldId);
  }
  for (const proposal of result.proposedScores) ids.add(proposal.fieldId);
  for (const item of result.missingInformation) if (item.fieldId !== null) ids.add(item.fieldId);
  for (const note of result.notesSuggestions) if (note.fieldId !== null) ids.add(note.fieldId);
  return [...ids];
}
