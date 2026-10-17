import { describe, expect, it } from "vitest";
import { z } from "zod";
import { HttpError, validationError, zodToFieldErrors } from "@/lib/http/errors";

describe("error mapping", () => {
  const schema = z.strictObject({ name: z.string().min(2), nested: z.strictObject({ n: z.number() }) });

  it("maps Zod issues to field errors with dotted paths", () => {
    const result = schema.safeParse({ name: "x", nested: { n: "no" } });
    expect(result.success).toBe(false);
    if (result.success) return;
    const fields = zodToFieldErrors(result.error).map((e) => e.field).sort();
    expect(fields).toEqual(["name", "nested.n"]);
  });

  it("marks root-level problems", () => {
    const result = schema.safeParse("not an object");
    if (result.success) throw new Error("expected failure");
    expect(zodToFieldErrors(result.error)[0]?.field).toBe("(root)");
  });

  it("builds a validation HttpError", () => {
    const result = schema.safeParse({});
    if (result.success) throw new Error("expected failure");
    const error = validationError(result.error);
    expect(error).toBeInstanceOf(HttpError);
    expect(error.type).toBe("validation-error");
    expect(error.fieldErrors?.length).toBeGreaterThan(0);
  });
});
