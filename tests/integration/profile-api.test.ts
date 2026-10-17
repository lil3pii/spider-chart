import { afterAll, describe, expect, it } from "vitest";
import { cleanupTestUsers, hasDatabase, signUpUser } from "./helpers";

type Envelope = { status: boolean; message: string; data: Record<string, unknown> | null; error: { type: string; traceId: string; errors?: { field: string }[] } | null };

describe.skipIf(!hasDatabase)("profile API and isolation (REQ-AUTH-03, REQ-PRO-01)", () => {
  afterAll(cleanupTestUsers);

  const url = "http://localhost:3000/api/v1/profile";
  const patch = (cookie: string, body: unknown, extra: Record<string, string> = {}) =>
    new Request(url, { method: "PATCH", headers: { cookie, "content-type": "application/json", origin: "http://localhost:3000", ...extra }, body: JSON.stringify(body) });

  it("rejects unauthenticated requests with the standard envelope", async () => {
    const { GET } = await import("@/app/api/v1/profile/route");
    const response = await GET(new Request(url));
    const body = (await response.json()) as Envelope;
    expect(response.status).toBe(401);
    expect(body.status).toBe(false);
    expect(body.data).toBeNull();
    expect(body.error?.type).toBe("unauthorized");
    expect(body.error?.traceId).toBeTruthy();
  });

  it("creates a default profile lazily and saves changes", async () => {
    const { GET, PATCH } = await import("@/app/api/v1/profile/route");
    const { cookie } = await signUpUser();
    const first = (await (await GET(new Request(url, { headers: { cookie } }))).json()) as Envelope;
    expect(first.status).toBe(true);
    expect(first.data?.preferredLanguage).toBe("en");

    const saved = await PATCH(patch(cookie, { preferredLanguage: "fa", timezone: "Europe/Amsterdam", mainPurpose: "Build habits" }));
    expect(saved.status).toBe(200);
    const again = (await (await GET(new Request(url, { headers: { cookie } }))).json()) as Envelope;
    expect(again.data).toMatchObject({ preferredLanguage: "fa", timezone: "Europe/Amsterdam", mainPurpose: "Build habits" });
  });

  it("returns field-level validation errors", async () => {
    const { PATCH } = await import("@/app/api/v1/profile/route");
    const { cookie } = await signUpUser();
    const response = await PATCH(patch(cookie, { timezone: "Mars/Olympus", unknownKey: 1 }));
    const body = (await response.json()) as Envelope;
    expect(response.status).toBe(400);
    expect(body.error?.type).toBe("validation-error");
    expect(body.error?.errors?.length).toBeGreaterThan(0);
  });

  it("rejects cross-origin mutations", async () => {
    const { PATCH } = await import("@/app/api/v1/profile/route");
    const { cookie } = await signUpUser();
    const response = await PATCH(patch(cookie, { aboutMe: "x" }, { origin: "http://evil.test" }));
    expect(response.status).toBe(403);
  });

  it("never lets one user see or change another user's profile", async () => {
    const { GET, PATCH } = await import("@/app/api/v1/profile/route");
    const a = await signUpUser();
    const b = await signUpUser();
    await PATCH(patch(a.cookie, { aboutMe: "private to A" }));
    const asB = (await (await GET(new Request(url, { headers: { cookie: b.cookie } }))).json()) as Envelope;
    expect(asB.data?.aboutMe).toBeNull();
    await PATCH(patch(b.cookie, { aboutMe: "B text" }));
    const asA = (await (await GET(new Request(url, { headers: { cookie: a.cookie } }))).json()) as Envelope;
    expect(asA.data?.aboutMe).toBe("private to A");
  });
});
