// Tests for the Phase 8 appearance helpers. The palette contract (all ten field colors readable on
// both surfaces) mirrors `tokens:check`, here enforced through the same pure math the services use.
import { FIELD_PALETTE } from "@/lib/fields/palette";
import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  hexToHslTriplet,
  hslToHex,
  isAccessibleOnSurfaces,
  pickOnColor,
  relativeLuminance,
  validHex,
} from "@/lib/theme/appearance";

describe("appearance helpers", () => {
  it("computes the canonical WCAG black/white ratio", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });

  it("gives every palette field color at least 3:1 on both theme surfaces", () => {
    for (const color of FIELD_PALETTE) expect(isAccessibleOnSurfaces(color)).toBe(true);
  });

  it("rejects colors that vanish on a surface", () => {
    expect(isAccessibleOnSurfaces("#0b0e14")).toBe(false); // near the dark surface
    expect(isAccessibleOnSurfaces("#f5f8fb")).toBe(false); // near the light surface
  });

  it("round-trips hex through hsl", () => {
    expect(hexToHslTriplet("#125BA6")).toBe("210 80% 36%"); // the stored default primary
    expect(hexToHslTriplet("#ff0000")).toBe("0 100% 50%");
    expect(hexToHslTriplet("#ffffff")).toBe("0 0% 100%");
    expect(hslToHex(0, 100, 50)).toBe("#ff0000");
    expect(hslToHex(0, 0, 100)).toBe("#ffffff");
    expect(hslToHex(0, 0, 0)).toBe("#000000");
    // Round-trips keep every palette color readable on both surfaces (the property the services enforce).
    for (const color of FIELD_PALETTE) {
      const parts = hexToHslTriplet(color).split(" ").map((part) => Number(part.replace("%", "")));
      expect(isAccessibleOnSurfaces(hslToHex(parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0))).toBe(true);
    }
  });

  it("picks white text on the default primary and dark ink on light accents", () => {
    expect(pickOnColor("#125ba6")).toBe("#ffffff");
    expect(pickOnColor("#fde047")).toBe("#141a24");
  });

  it("computes luminance inside the valid range", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 5);
  });

  it("validates hex shape strictly", () => {
    expect(validHex("#125BA6")).toBe(true);
    expect(validHex("#125BA")).toBe(false);
    expect(validHex("125BA6")).toBe(false);
    expect(validHex("#12 5A6")).toBe(false);
  });
});
