import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import { t, type MessageKey } from "@/lib/i18n/t";

describe("i18n", () => {
  it("has a non-empty string for every key", () => {
    for (const [key, value] of Object.entries(en)) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it("substitutes parameters and keeps unknown placeholders visible", () => {
    expect(t("placeholder.status", { phase: 3 })).toContain("phase 3");
    expect(t("placeholder.status")).toContain("{phase}");
  });

  it("contains only ASCII-safe default strings (English-only policy)", () => {
    for (const key of Object.keys(en) as MessageKey[]) expect(/[\u0600-\u06FF]/.test(t(key))).toBe(false);
  });
});
