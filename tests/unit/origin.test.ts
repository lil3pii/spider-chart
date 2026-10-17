import { describe, expect, it } from "vitest";
import { isAllowedOrigin } from "@/lib/http/origin";

const allowedOrigin = "http://localhost:3000";
const check = (method: string, origin: string | null, secFetchSite: string | null = null) =>
  isAllowedOrigin({ method, origin, secFetchSite, allowedOrigin });

describe("origin check", () => {
  it("lets safe methods through", () => {
    expect(check("GET", "http://evil.test")).toBe(true);
  });
  it("requires an exact Origin match for mutating requests", () => {
    expect(check("PATCH", allowedOrigin)).toBe(true);
    expect(check("PATCH", "http://evil.test")).toBe(false);
    expect(check("POST", "http://localhost:3000.evil.test")).toBe(false);
  });
  it("falls back to Sec-Fetch-Site when Origin is absent", () => {
    expect(check("POST", null, "cross-site")).toBe(false);
    expect(check("POST", null, "same-site")).toBe(false);
    expect(check("POST", null, "same-origin")).toBe(true);
    expect(check("POST", null, null)).toBe(true);
  });
});
