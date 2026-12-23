// Hardened transport tests (D-82): DNS validation, pinning, redirects, size cap, timeout —
// verified against the ACTUAL connection seam (injected lookup/request fakes), not URL strings.
import { describe, expect, it } from "vitest";
import {
  createHardenedFetch,
  type HardenedRequestFn,
  type HardenedRequestOptions,
  type HardenedResponseLike,
} from "@/lib/ai/adapters/hardened-fetch";

const PUBLIC_BODY = { id: "m", choices: [{ message: { role: "assistant", content: "ok" } }] };
const KEY = ["sk-test", "PROVIDERECHO1234567890"].join("-");

type FakeRequest = {
  options: HardenedRequestOptions;
  call: number;
  calls: { lookupHost: string; pinnedAddress: string }[];
};
type Spec = { statusCode: number; headers?: Record<string, string>; body?: string };

function makeHarness(opts: {
  request?: (options: HardenedRequestOptions, call: number) => Spec;
  lookup?: (hostname: string, call: number) => string[];
}) {
  const calls: FakeRequest[] = [];
  const lookupHosts: string[] = [];
  const lookup = async (hostname: string) => {
    lookupHosts.push(hostname);
    const answers = opts.lookup?.(hostname, lookupHosts.length) ?? ["93.184.216.34"];
    return answers.map((address: string) => ({ address, family: address.includes(":") ? (6 as const) : (4 as const) }));
  };
  const request = (options: HardenedRequestOptions): HardenedResponseLike => {
    calls.push({ options: { ...options, headers: { ...options.headers } }, call: calls.length, calls: [] });
    const entry = calls[calls.length - 1]!;
    // Simulate the connect-time resolution: the pinned lookup yields the validated address only.
    options.lookup?.(options.host, {}, (error, resolved) => {
      const address = Array.isArray(resolved) ? (resolved[0]?.address ?? "?") : typeof resolved === "string" ? resolved : "?";
      entry.calls.push({ lookupHost: options.host, pinnedAddress: error ? `ERROR:${error.message}` : address });
    });
    const spec = opts.request?.(options, calls.length - 1) ?? { statusCode: 200, headers: {}, body: JSON.stringify(PUBLIC_BODY) };

    // A transport-level failure (statusCode 0) surfaces as an error on the REQUEST object.
    if (spec.statusCode === 0) {
      return {
        headers: {},
        on(event: string, cb: (arg?: unknown) => void) {
          if (event === "error") setTimeout(() => cb(new Error("timeout-error")), 20);
        },
        end() {},
        write() {},
        destroy() {},
      };
    }

    // Normal delivery: status, headers and body arrive on the RESPONSE object (node:https behaviour).
    const incoming: HardenedResponseLike = {
      statusCode: spec.statusCode,
      headers: spec.headers ?? {},
      on(event: string, cb: (arg?: unknown) => void) {
        if (event === "data" && spec.body !== undefined) cb(Buffer.from(spec.body));
        if (event === "end") cb();
      },
      end() {},
      write() {},
      destroy() {},
    };

    return {
      headers: {},
      on(event: string, cb: (arg?: unknown) => void) {
        if (event === "response") setTimeout(() => cb(incoming), 0);
      },
      end() {},
      write() {},
      destroy() {},
    };
  };
  const fetch = createHardenedFetch({ lookup, request: request as unknown as HardenedRequestFn, maxRedirects: 3 });
  return { calls, lookupHosts, fetch };
}

describe("hardened transport: DNS validation and pinning (D-82)", () => {
  it("R-sec-1 DNS answer resolving to a private IPv4 is rejected before any socket opens", async () => {
    const harness = makeHarness({ lookup: () => ["10.0.0.5"] });
    let error: Error | null = null;
    await harness.fetch("https://evil.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("security policy")).toBe(true);
    expect(harness.calls.length).toBe(0);
    expect(harness.lookupHosts).toEqual(["evil.example.com"]);
  });
  it("R-sec-2 DNS answer resolving to a private IPv6 is rejected", async () => {
    const harness = makeHarness({ lookup: () => ["fe80::1"] });
    let error: Error | null = null;
    await harness.fetch("https://v6-evil.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("security policy")).toBe(true);
    expect(harness.calls.length).toBe(0);
  });
  it("R-sec-3 DNS rebinding: the pinned address stays at the validated value and no second lookup occurs", async () => {
    // First request resolves public; a SECOND request would resolve private (rebinding) — but the
    // connection of the first request was pinned to the validated address.
    let call = 0;
    const harness = makeHarness({
      lookup: () => {
        call += 1;
        return call === 1 ? ["93.184.216.34"] : ["10.0.0.5"];
      },
    });
    const response = await harness.fetch("https://ok.example.com/v1", { signal: AbortSignal.timeout(5000) });
    expect(response.status).toBe(200);
    expect(harness.lookupHosts).toEqual(["ok.example.com"]);
    expect(harness.calls[0]?.calls[0]?.pinnedAddress).toBe("93.184.216.34");
  });
  it("R-sec-10 IPv4-mapped IPv6 carrying a private IPv4 is rejected", async () => {
    const harness = makeHarness({ lookup: () => ["::ffff:10.0.0.1"] });
    let error: Error | null = null;
    await harness.fetch("https://mapped.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("security policy")).toBe(true);
    expect(harness.calls.length).toBe(0);
  });
});

describe("hardened transport: redirects (D-82)", () => {
  it("R-sec-4 redirect to 127.0.0.1 is rejected", async () => {
    const harness = makeHarness({
      request: (options, call): Spec =>
        call === 0
          ? { statusCode: 302, headers: { location: "https://127.0.0.1/v1" } }
          : { statusCode: 200, headers: {}, body: JSON.stringify(PUBLIC_BODY) },
      lookup: (host) => (host === "127.0.0.1" ? ["127.0.0.1"] : ["93.184.216.34"]),
    });
    let error: Error | null = null;
    await harness.fetch("https://redirect.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("security policy")).toBe(true);
    expect(harness.calls.filter((c) => c.options.host === "127.0.0.1").length).toBe(0);
  });
  it("R-sec-5 redirect to 169.254.169.254 (cloud metadata) is rejected", async () => {
    const harness = makeHarness({
      request: (options, call): Spec =>
        call === 0
          ? { statusCode: 302, headers: { location: "https://169.254.169.254/latest/meta-data" } }
          : { statusCode: 200, headers: {}, body: "{}" },
      lookup: (host) => (host === "169.254.169.254" ? ["169.254.169.254"] : ["93.184.216.34"]),
    });
    let error: Error | null = null;
    await harness.fetch("https://redirect.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("security policy")).toBe(true);
    expect(harness.calls.filter((c) => c.options.host === "169.254.169.254").length).toBe(0);
  });
  it("R-sec-6 redirect to IPv6 loopback is rejected", async () => {
    const harness = makeHarness({
      request: (options, call): Spec =>
        call === 0
          ? { statusCode: 302, headers: { location: "https://[::1]/v1" } }
          : { statusCode: 200, headers: {}, body: "{}" },
      lookup: (host) => (host === "[::1]" ? ["::1"] : ["93.184.216.34"]),
    });
    let error: Error | null = null;
    await harness.fetch("https://redirect.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("security policy")).toBe(true);
    expect(harness.calls.filter((c) => c.options.host === "[::1]").length).toBe(0);
  });
  it("R-sec-7 cross-origin redirect drops the Authorization header", async () => {
    const harness = makeHarness({
      request: (options, call): Spec =>
        call === 0
          ? { statusCode: 302, headers: { location: "https://other.example.com/v1" } }
          : { statusCode: 200, headers: {}, body: JSON.stringify(PUBLIC_BODY) },
      lookup: () => ["93.184.216.34"],
    });
    const response = await harness.fetch("https://redirect.example.com/v1", {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ x: 1 }),
      signal: AbortSignal.timeout(5000),
    });
    expect(response.status).toBe(200);
    expect(harness.calls[1]?.options.headers.authorization).toBeUndefined();
    expect(harness.calls[0]?.options.headers.authorization).toBe(`Bearer ${KEY}`);
  });
  it("R-sec-8 same-host different-port redirect keeps the flow but never forwards the key", async () => {
    const harness = makeHarness({
      request: (options, call): Spec =>
        call === 0
          ? { statusCode: 307, headers: { location: "https://redirect.example.com:8443/v1" } }
          : { statusCode: 200, headers: {}, body: JSON.stringify(PUBLIC_BODY) },
      lookup: () => ["93.184.216.34"],
    });
    const response = await harness.fetch("https://redirect.example.com/v1", {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ x: 1 }),
      signal: AbortSignal.timeout(5000),
    });
    expect(response.status).toBe(200);
    expect(harness.calls[1]?.options.headers.authorization).toBeUndefined();
    expect(harness.calls[1]?.options.port).toBe(8443);
  });
  it("R-sec-9 HTTPS-to-HTTP downgrade is rejected", async () => {
    const harness = makeHarness({
      request: (options, call): Spec => (call === 0 ? { statusCode: 302, headers: { location: "http://redirect.example.com/v1" } } : { statusCode: 200, headers: {}, body: "{}" }),
      lookup: () => ["93.184.216.34"],
    });
    let error: Error | null = null;
    await harness.fetch("https://redirect.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("downgrade")).toBe(true);
    expect(harness.calls.filter((c) => c.options.port === 80).length).toBe(0);
  });
});

describe("hardened transport: response and timeout security (D-82)", () => {
  it("R-sec-11 missing Content-Length: the byte cap still applies to chunked responses", async () => {
    const big = "x".repeat(9_000_000);
    const harness = makeHarness({ request: () => ({ statusCode: 200, headers: {}, body: big }) });
    let error: Error | null = null;
    await harness.fetch("https://public.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("size limit")).toBe(true);
  });
  it("R-sec-12 oversized chunked response aborts mid-stream", async () => {
    const harness = makeHarness({ request: () => ({ statusCode: 200, headers: {}, body: "y".repeat(9_000_000) }) });
    let error: Error | null = null;
    await harness.fetch("https://public.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("size limit")).toBe(true);
  });
  it("R-sec-13 timeout propagates as a timeout error", async () => {
    const harness = makeHarness({
      request: () => ({
        statusCode: 0,
        headers: {},
        on(event: string, cb: (chunk?: unknown) => void) {
          if (event === "error") setTimeout(() => cb(new Error("timeout-error")), 20);
        },
        destroy() {},
      }),
      lookup: () => ["93.184.216.34"],
    });
    let error: Error | null = null;
    await harness.fetch("https://public.example.com/v1", { signal: AbortSignal.timeout(5000) }).catch((e: Error) => (error = e));
    expect(String(error).includes("timeout-error")).toBe(true);
  });
  it("R-sec-14 normal valid public-provider request succeeds end to end", async () => {
    const harness = makeHarness({ request: () => ({ statusCode: 200, headers: {}, body: JSON.stringify(PUBLIC_BODY) }), lookup: () => ["93.184.216.34"] });
    const response = await harness.fetch("https://public.example.com/v1", { signal: AbortSignal.timeout(5000) });
    expect(response.status).toBe(200);
    expect(response.ok).toBe(true);
    expect(await response.text()).toContain("ok");
    expect(harness.lookupHosts).toEqual(["public.example.com"]);
  });
});
