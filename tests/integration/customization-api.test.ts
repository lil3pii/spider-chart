// Phase 8 API checks: custom colors are validated server-side against the two theme surfaces, and a
// valid appearance round-trips through the settings endpoint.
import { describe, expect, it, afterAll } from "vitest";
import { FIELD_PALETTE } from "@/lib/fields/palette";
import { call } from "./api-helpers";
import { cleanupIntegrationData, hasDatabase, signUpUser } from "./helpers";

describe.skipIf(!hasDatabase)("Phase 8 customization API", () => {
  afterAll(() => cleanupIntegrationData());

  it("saves a valid custom appearance and returns it", async () => {
    const { cookie } = await signUpUser();
    const body = { theme: "dark", primaryColor: FIELD_PALETTE[2], secondaryColor: FIELD_PALETTE[4], fontFamily: "serif", reducedMotion: "on" };
    const res = await call("PATCH", "/settings", cookie, body);
    expect(res.status).toBe(200);
    expect(res.body?.data).toMatchObject(body);
    const read = await call("GET", "/settings", cookie);
    expect(read.body?.data).toMatchObject(body);
  });

  it("rejects a primary color that is unreadable on a surface", async () => {
    const { cookie } = await signUpUser();
    const res = await call("PATCH", "/settings", cookie, { primaryColor: "#0b0e14" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body?.error?.errors?.some((e) => e.code === "COLOR_UNREADABLE")).toBe(true);
  });

  it("rejects a secondary color that is unreadable on a surface", async () => {
    const { cookie } = await signUpUser();
    const res = await call("PATCH", "/settings", cookie, { secondaryColor: "#f5f8fb" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body?.error?.errors?.some((e) => e.code === "COLOR_UNREADABLE")).toBe(true);
  });

  it("rejects a field color that is unreadable on a surface and accepts a readable custom one", async () => {
    const { cookie } = await signUpUser();
    const bad = await call("POST", "/fields", cookie, { name: "Unreadable", color: "#0b0e14" });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect(bad.body?.error?.errors?.some((e) => e.code === "COLOR_UNREADABLE")).toBe(true);

    // #0f7fdb sits between the two surface luminance bounds: ≥3:1 on light and on dark.
    const good = await call("POST", "/fields", cookie, { name: "Readable custom", color: "#0f7fdb" });
    expect(good.status).toBe(201);
    expect(good.body?.data.color).toBe("#0f7fdb");

    const patch = await call("PATCH", `/fields/${(good.body?.data as unknown as { id: string }).id}`, cookie, { color: "#0b0e14" });
    expect(patch.status).toBeGreaterThanOrEqual(400);
  });
});
