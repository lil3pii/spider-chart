import { describe, expect, it } from "vitest";
import { z } from "zod";
import { apiFailureSchema, apiSuccessSchema, errorTypeSchema } from "@/contracts";
import { ERROR_STATUS, failureEnvelope, sanitizeRequestId, successEnvelope } from "@/lib/http/envelope";

describe("response envelope", () => {
  it("builds a success envelope that satisfies the contract schema", () => {
    const schema = apiSuccessSchema(z.object({ ok: z.boolean() }));
    expect(schema.safeParse(successEnvelope({ ok: true })).success).toBe(true);
  });

  it("builds a failure envelope that satisfies the contract schema", () => {
    const envelope = failureEnvelope("not-found", "Missing", "trace-1");
    expect(apiFailureSchema.safeParse(envelope).success).toBe(true);
    expect(envelope.data).toBeNull();
  });

  it("includes field errors only for validation failures", () => {
    const withErrors = failureEnvelope("validation-error", "Invalid", "t", [
      { field: "name", message: "Required", code: "REQUIRED" },
    ]);
    expect(withErrors.error.errors).toHaveLength(1);
    expect("errors" in failureEnvelope("not-found", "x", "t").error).toBe(false);
  });

  it("maps every error type to an HTTP status", () => {
    for (const type of errorTypeSchema.options) expect(ERROR_STATUS[type]).toBeGreaterThanOrEqual(400);
  });

  it("accepts only safe request ids", () => {
    expect(sanitizeRequestId("req-abc_1.2")).toBe("req-abc_1.2");
    expect(sanitizeRequestId("bad id with spaces")).toBeNull();
    expect(sanitizeRequestId("x".repeat(65))).toBeNull();
    expect(sanitizeRequestId(null)).toBeNull();
  });
});
