import { describe, expect, it } from "vitest";
import {
  AI_TURN_SCHEMA_VERSION,
  aiTurnResultV1Schema,
  collectReferencedFieldIds,
  connectionSchema,
  manualAssessmentSchema,
  paginationQuerySchema,
  parseIncludes,
  proposedScoreSchema,
} from "@/contracts";

const id = () => crypto.randomUUID();

describe("assessment rules", () => {
  it("requires partialRatio exactly when completion is partial", () => {
    const fieldId = id();
    expect(manualAssessmentSchema.safeParse({ fieldId, completion: "partial" }).success).toBe(false);
    expect(manualAssessmentSchema.safeParse({ fieldId, completion: "partial", partialRatio: 0.5 }).success).toBe(true);
    expect(manualAssessmentSchema.safeParse({ fieldId, completion: "complete", partialRatio: 0.5 }).success).toBe(false);
  });

  it("rejects ratios outside the allowed buckets instead of rounding", () => {
    expect(manualAssessmentSchema.safeParse({ fieldId: id(), completion: "partial", partialRatio: 0.6 }).success).toBe(false);
  });

  it("only allows an excuse category with missed or excused", () => {
    const fieldId = id();
    expect(manualAssessmentSchema.safeParse({ fieldId, completion: "complete", excuseCategory: "illness" }).success).toBe(false);
    expect(manualAssessmentSchema.safeParse({ fieldId, completion: "missed", excuseCategory: "illness" }).success).toBe(true);
  });
});

describe("AI turn contract", () => {
  const base = () => ({
    schemaVersion: AI_TURN_SCHEMA_VERSION,
    reply: "Done.",
    detectedActivities: [],
    affectedFieldIds: [],
    subfieldEvents: [],
    proposedScores: [],
    missingInformation: [],
    requiresConfirmation: true,
    notesSuggestions: [],
    memoryCandidates: [],
    warnings: [],
  });

  it("accepts a minimal valid result", () => {
    expect(aiTurnResultV1Schema.safeParse(base()).success).toBe(true);
  });

  it("rejects unknown top-level keys", () => {
    expect(aiTurnResultV1Schema.safeParse({ ...base(), deleteField: "x" }).success).toBe(false);
  });

  it("rejects a numeric score smuggled into a proposal", () => {
    const clean = {
      fieldId: id(), activityKey: "gym-session", completion: "complete",
      evidence: ["I went to the gym"], reasoning: "User said so", confidence: 0.9,
    };
    expect(proposedScoreSchema.safeParse(clean).success).toBe(true);
    expect(proposedScoreSchema.safeParse({ ...clean, score: 10 }).success).toBe(false);
  });

  it("collects every referenced field id once", () => {
    const shared = id();
    const result = aiTurnResultV1Schema.parse({
      ...base(),
      affectedFieldIds: [shared],
      missingInformation: [{ fieldId: shared, question: "Which muscle group?" }],
      notesSuggestions: [{ fieldId: null, body: "Tired" }],
    });
    expect(collectReferencedFieldIds(result)).toEqual([shared]);
  });
});

describe("api helpers", () => {
  it("caps the page size at 100 and applies defaults", () => {
    expect(paginationQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  it("accepts whitelisted includes only", () => {
    expect(parseIncludes("children,settingsHistory", ["children", "settingsHistory"])).toEqual(["children", "settingsHistory"]);
    expect(() => parseIncludes("secrets", ["children"])).toThrow(RangeError);
    expect(() => parseIncludes("a.b.c.d", ["a.b.c.d"])).toThrow(RangeError);
  });

  it("never allows key material in a connection response", () => {
    const connection = {
      id: id(), provider: "openrouter", label: "Main", keyMask: "••••abcd", status: "valid", lastError: null,
      lastValidatedAt: null, isDefault: true, defaultModelId: null, baseUrl: null, contextBreadth: "current_conversation", createdAt: "2026-10-17T00:00:00Z", updatedAt: "2026-10-17T00:00:00Z",
    };
    expect(connectionSchema.safeParse(connection).success).toBe(true);
    expect(connectionSchema.safeParse({ ...connection, apiKey: "sk-secret" }).success).toBe(false);
  });
});
