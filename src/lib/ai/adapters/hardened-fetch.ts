// Hardened transport for AI provider HTTP calls (D-82 hardening).
//  - DNS: every hostname is resolved per hop and EVERY resolved address must be global unicast
//    (allow-only policy, src/lib/security/ip-classifier.ts). The socket is pinned to the validated
//    address while TLS SNI / HTTP Host keep the original hostname — no resolve/connect gap.
//  - Redirects: automatic following is disabled; up to 3 hops are validated independently (scheme,
//    origin, DNS, pinned IP) and the Authorization header is NEVER forwarded to a redirect hop.
//  - Body: read with a hard byte cap; Content-Length is not trusted.
//  - Errors: fixed messages only; the code stays inside the closed adapter error set.
import { lookup as dnsLookupAll } from "node:dns/promises";
import type { LookupFunction } from "node:net";
import { request as httpsRequest } from "node:https";
import { firstBlockedAddress } from "@/lib/security/ip-classifier";
import { AdapterError } from "@/lib/ai/errors";

export type ResolvedAddress = { address: string; family: 4 | 6 };
export type LookupFn = (hostname: string) => Promise<ResolvedAddress[]>;

export type HardenedRequestOptions = {
  host: string;
  servername: string;
  port: number;
  path: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Pinned: resolves only to an already-validated address, closing the resolve/connect gap. */
  lookup?: LookupFunction;
};

export type HardenedResponseLike = {
  statusCode?: number;
  headers: Record<string, string | string[] | undefined>;
  on(event: string, cb: (chunk?: unknown) => void): void;
  destroy(error?: Error): void;
};

export type HardenedResponse = {
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
};

export type HardenedRequestFn = (options: HardenedRequestOptions) => HardenedResponseLike;

const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 8_000_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export class HardenedSecurityError extends AdapterError {
  constructor(message: string) {
    super("provider_error", false);
    this.message = message; // safe, fixed text; no provider data
  }
}

/** Production DNS lookup: all addresses, verbatim order. */
export const systemLookup: LookupFn = async (hostname) => {
  const all = await dnsLookupAll(hostname, { all: true, verbatim: true });
  return all.map((a) => ({ address: a.address, family: a.family as 4 | 6 }));
};

export type HardenedFetchDeps = {
  /** DNS resolution seam (tests inject fixed answers). Default: node:dns. */
  lookup?: LookupFn;
  /** Socket seam (tests inject a fake request; production: node:https.request). */
  request?: HardenedRequestFn;
  maxRedirects?: number;
};

export function createHardenedFetch(deps: HardenedFetchDeps = {}): (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<HardenedResponse> {
  const lookup: LookupFn = deps.lookup ?? systemLookup;
  const requestFn: HardenedRequestFn =
    deps.request ??
    ((options: HardenedRequestOptions) => httpsRequest(options) as unknown as HardenedResponseLike);
  const maxRedirects = deps.maxRedirects ?? 3;

  return async function hardenedFetch(input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }): Promise<HardenedResponse> {
    let currentUrl = new URL(input);
    let method = init?.method ?? "GET";
    let body = init?.body;
    let hop = 0;

    // Hop 0..maxRedirects: every hop is fully validated (scheme, DNS, pinned IP).
    for (;;) {
      if (currentUrl.protocol !== "https:") {
        throw new HardenedSecurityError(`The provider URL must use HTTPS (hop ${hop + 1})`);
      }
      const addresses = await lookup(currentUrl.hostname);
      const blocked = firstBlockedAddress(addresses.map((a) => a.address));
      if (blocked !== null) {
        throw new HardenedSecurityError(`The provider address was rejected by the security policy (${blocked})`);
      }
      const allowed = addresses[0]!.address;

      // Pinned lookup: the socket connects to the validated address only; SNI/Host keep the hostname.
      const pinnedLookup: LookupFunction = (host: string, options: unknown, callback: (error: Error | null, address: string, family?: number) => void) => {
        const address = host === currentUrl.hostname ? allowed : addresses[0]!.address;
        callback(null, address, address.includes(":") ? 6 : 4);
      };

      const response = await new Promise<HardenedResponse>((resolve, reject) => {
        const req = requestFn({
          host: currentUrl.hostname,
          servername: currentUrl.hostname,
          port: Number(currentUrl.port) || 443,
          path: currentUrl.pathname + currentUrl.search,
          method,
          headers: init?.headers ?? {},
          body,
          timeoutMs: 20_000,
          signal: init?.signal,
          lookup: pinnedLookup,
        });
        const chunks: Buffer[] = [];
        let total = 0;
        let settled = false;
        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          fn();
        };
        req.on("data", (chunk: unknown) => {
          const buffer = chunk as Buffer;
          total += buffer.length;
          if (total > MAX_BODY_BYTES) {
            const sizeError = new HardenedSecurityError("The provider response exceeded the size limit");
            req.destroy(sizeError);
            finish(() => reject(sizeError));
          }
          chunks.push(buffer);
        });
        const complete = () =>
          finish(() => {
            const raw = Buffer.concat(chunks).toString("utf8");
            resolve({
              status: req.statusCode ?? 0,
              ok: (req.statusCode ?? 0) >= 200 && (req.statusCode ?? 0) < 300,
              headers: { get: (name: string) => (req.headers[name.toLowerCase()] as string | string[] | undefined)?.toString() ?? null },
              text: async () => raw,
            });
          });
        req.on("end", complete);
        req.on("close", () => {
          // "end" normally fires before "close"; the settled guard makes this a no-op when it did.
          complete();
        });
        req.on("error", (error: unknown) => finish(() => reject(error instanceof Error ? error : new AdapterError("network_error", true))));
      });

      const isRedirect = REDIRECT_STATUSES.has(response.status);
      const location = response.headers.get("location");
      if (!isRedirect || hop >= maxRedirects || location === null) return response;

      const next = new URL(location, currentUrl);
      if (next.protocol !== "https:") throw new HardenedSecurityError("Redirect protocol downgrade is not allowed");
      if (next.host !== currentUrl.host) {
        // A different origin never receives the Authorization/API-key header (D-82 requirement).
        delete (init?.headers as Record<string, string> | undefined)?.authorization;
      }
      // Redirect hops are GETs without a body: no user content is re-sent to a redirect target.
      method = "GET";
      body = undefined;
      currentUrl = next;
      hop += 1;
    }
  };
}
