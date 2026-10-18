// Field (category) hierarchy contracts. Requirements: REQ-SCR-02, REQ-NST-01.
import { z } from "zod";
import {
  colorSchema,
  difficultySchema,
  idSchema,
  isoDateTimeSchema,
  paginatedSchema,
  paginationQuerySchema,
  queryBooleanSchema,
} from "./common";

/** Configurable limits (Master Prompt section 9). Values are defaults; the service reads overrides from config. */
export const FIELD_LIMITS = {
  maxDepth: 5,
  maxFieldsPerUser: 100, // keeps the full tree inside one page at the maximum page size
  nameMax: 80,
  descriptionMax: 500,
  goalMax: 1000,
} as const;

/** Defaults applied by the service on create. Not encoded in the schema so PATCH can never reset a value. */
export const FIELD_DEFAULTS = {
  difficulty: 5,
  importanceWeight: 1,
} as const;

export const importanceWeightSchema = z.number().min(0.5).max(2);
/** Weight of a parent's own trend inside its rollup. null = automatic (0.4 with own goal, 0 without). */
export const selfWeightSchema = z.number().min(0).max(1);

export const scheduleSchema = z.strictObject({
  /** weekday 0 = Sunday ... 6 = Saturday, evaluated in the user's timezone. */
  weekly: z
    .array(
      z.strictObject({
        weekday: z.number().int().min(0).max(6),
        kind: z.enum(["expected", "rest"]),
        sessionPlan: z.string().trim().min(1).max(60).optional(),
      }),
    )
    .max(14),
  /** Named session plans, e.g. "pull" -> [biceps, lats, back] field ids. Used to derive expectation. */
  sessionPlans: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(60),
        fieldIds: z.array(idSchema).min(1).max(50),
      }),
    )
    .max(14),
});

export const fieldSchema = z.strictObject({
  id: idSchema,
  parentId: idSchema.nullable(),
  depth: z.number().int().min(0).max(FIELD_LIMITS.maxDepth),
  sortOrder: z.number().int().min(0),
  name: z.string().min(1).max(FIELD_LIMITS.nameMax),
  description: z.string().max(FIELD_LIMITS.descriptionMax).nullable(),
  color: colorSchema,
  difficulty: difficultySchema,
  importanceWeight: importanceWeightSchema,
  selfWeight: selfWeightSchema.nullable(),
  goalText: z.string().max(FIELD_LIMITS.goalMax).nullable(),
  schedule: scheduleSchema.nullable(),
  archivedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const createFieldRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(FIELD_LIMITS.nameMax),
  parentId: idSchema.nullish(),
  description: z.string().trim().max(FIELD_LIMITS.descriptionMax).nullish(),
  color: colorSchema.optional(),
  difficulty: difficultySchema.optional(),
  importanceWeight: importanceWeightSchema.optional(),
  selfWeight: selfWeightSchema.nullish(),
  goalText: z.string().trim().max(FIELD_LIMITS.goalMax).nullish(),
  schedule: scheduleSchema.nullish(),
});

export const updateFieldRequestSchema = createFieldRequestSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { error: "At least one property is required" });

export const listFieldsQuerySchema = paginationQuerySchema.extend({
  parentId: idSchema.optional(),
  includeArchived: queryBooleanSchema,
  include: z.string().optional(), // validated with parseIncludes against ["children", "settingsHistory"]
});

export const deleteFieldQuerySchema = z.object({
  mode: z.enum(["archive", "delete"]).default("archive"),
  /** Required (true) for mode=delete when the field or its descendants have history. */
  confirmHistoryLoss: queryBooleanSchema,
});

export const reorderFieldsRequestSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: idSchema,
        parentId: idSchema.nullable(),
        sortOrder: z.number().int().min(0),
      }),
    )
    .min(1)
    .max(FIELD_LIMITS.maxFieldsPerUser),
});

export const fieldListResponseSchema = paginatedSchema(fieldSchema);

export type Field = z.infer<typeof fieldSchema>;
export type FieldSchedule = z.infer<typeof scheduleSchema>;
export type CreateFieldRequest = z.infer<typeof createFieldRequestSchema>;
export type UpdateFieldRequest = z.infer<typeof updateFieldRequestSchema>;

export const settingsRevisionSchema = z.strictObject({
  id: idSchema,
  changedAt: isoDateTimeSchema,
  before: z.record(z.string(), z.unknown()),
  after: z.record(z.string(), z.unknown()),
});

/** Field plus optional relations, selected with `?include=children,settingsHistory`. */
export const fieldDetailSchema = fieldSchema.extend({
  children: z.array(fieldSchema).optional(),
  settingsHistory: z.array(settingsRevisionSchema).optional(),
});

export const FIELD_INCLUDES = ["children", "settingsHistory"] as const;

export const getFieldQuerySchema = z.object({ include: z.string().optional() });

export type FieldDetail = z.infer<typeof fieldDetailSchema>;
