import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "@/lib/db/errors";
import { dateOnly, localDateInZone, toLocalDateString } from "@/lib/time";

describe("time helpers", () => {
  it("uses the user's calendar day, not UTC's", () => {
    const instant = new Date("2026-10-17T23:30:00Z");
    expect(localDateInZone(instant, "UTC")).toBe("2026-10-17");
    expect(localDateInZone(instant, "Asia/Tehran")).toBe("2026-10-18");
    expect(localDateInZone(instant, "America/Los_Angeles")).toBe("2026-10-17");
  });
  it("falls back to UTC for an unknown zone", () => {
    expect(localDateInZone(new Date("2026-10-17T12:00:00Z"), "Mars/Olympus")).toBe("2026-10-17");
  });
  it("round-trips date-only values", () => {
    expect(toLocalDateString(dateOnly("2026-02-28"))).toBe("2026-02-28");
  });
});

describe("unique violation detection", () => {
  it("recognises Prisma and Postgres codes and messages", () => {
    expect(isUniqueViolation({ code: "P2002" })).toBe(true);
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation(new Error("duplicate key value violates unique constraint"))).toBe(true);
  });
  it("ignores everything else", () => {
    expect(isUniqueViolation(new Error("boom"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation({ code: "P2025" })).toBe(false);
  });
});
