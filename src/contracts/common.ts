// Spider Chart API contracts: shared primitives, response envelope, pagination, errors.
// Source of truth for docs/API_CONTRACTS.md. Types are derived from schemas with z.infer.
// Status: DRAFT (Phase 0). Syntax-checked only; full type check happens after `npm install` (Phase 1).
import { z } from "zod";

export const API_VERSION = "v1" as const;

export const PAGINATION = { defaultLimit: 20, maxLimit: 100 } as const;

// ---- Primitives -----------------------------------------------------------------------------

export const idSchema = z.uuid();
/** Calendar day in the user's timezone, `YYYY-MM-DD`. */
export const localDateSchema = z.iso.date();
/** Instant in UTC, ISO 8601, e.g. `2026-10-17T09:30:00Z`. */
export const isoDateTimeSchema = z.iso.datetime();
export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected a #RRGGBB color");
export const difficultySchema = z.number().int().min(1).max(10);
/** Every score on the radar and in trends uses one fixed 0-10 scale. */
export const scoreSchema = z.number().min(0).max(10);
export const confidenceSchema = z.number().min(0).max(1);

/** Query-string boolean: only "true" or "false" are accepted; absent means false. */
export const queryBooleanSchema = z
  .enum(["true", "false"])
  .optional()
  .transform((value) => value === "true");

// ---- Errors ---------------------------------------------------------------------------------

export const errorTypeSchema = z.enum([
  "validation-error",
  "unauthorized",
  "forbidden",
  "not-found",
  "conflict",
  "idempotency-conflict",
  "rate-limited",
  "provider-error",
  "provider-timeout",
  "service-unavailable",
  "internal-error",
]);

export const fieldErrorSchema = z.strictObject({
  field: z.string(),
  message: z.string(),
  code: z.string(),
});

export const apiErrorSchema = z.strictObject({
  type: errorTypeSchema,
  detail: z.string(),
  traceId: z.string(),
  /** Present only for `validation-error`. */
  errors: z.array(fieldErrorSchema).optional(),
});

// ---- Envelope -------------------------------------------------------------------------------

export function apiSuccessSchema<S extends z.ZodType>(data: S) {
  return z.strictObject({
    status: z.literal(true),
    message: z.string(),
    data,
    error: z.null(),
  });
}

export const apiFailureSchema = z.strictObject({
  status: z.literal(false),
  message: z.string(),
  data: z.null(),
  error: apiErrorSchema,
});

export function apiResponseSchema<S extends z.ZodType>(data: S) {
  return z.discriminatedUnion("status", [apiSuccessSchema(data), apiFailureSchema]);
}

// ---- Pagination -----------------------------------------------------------------------------

export function paginatedSchema<S extends z.ZodType>(item: S) {
  return z.strictObject({
    items: z.array(item), // always an array, never null
    total: z.number().int().nonnegative(),
    page: z.number().int().min(1),
    limit: z.number().int().min(1).max(PAGINATION.maxLimit),
    totalPages: z.number().int().nonnegative(),
  });
}

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(PAGINATION.maxLimit).default(PAGINATION.defaultLimit),
});

// ---- Derived types --------------------------------------------------------------------------

export type ApiError = z.infer<typeof apiErrorSchema>;
export type ApiFailure = z.infer<typeof apiFailureSchema>;
export type ApiSuccess<S extends z.ZodType> = z.infer<ReturnType<typeof apiSuccessSchema<S>>>;
export type Paginated<S extends z.ZodType> = z.infer<ReturnType<typeof paginatedSchema<S>>>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

// ---- Includes -------------------------------------------------------------------------------

export const MAX_INCLUDE_DEPTH = 3;

/**
 * Parses `?include=a,b.c` against a per-route whitelist.
 * Throws RangeError for unknown or too deeply nested includes; handlers map it to `validation-error`.
 */
export function parseIncludes(
  raw: string | undefined,
  allowed: readonly string[],
  maxDepth: number = MAX_INCLUDE_DEPTH,
): string[] {
  if (!raw) return [];
  const parts = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  for (const part of parts) {
    if (!allowed.includes(part) || part.split(".").length > maxDepth) {
      throw new RangeError(`Unsupported include: ${part}`);
    }
  }
  return [...new Set(parts)];
}
