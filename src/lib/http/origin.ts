// CSRF defence for cookie-authenticated mutating requests (SECURITY.md T9): SameSite=Lax cookies plus an Origin check.
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Hostnames that all name the local machine. */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export type OriginCheckInput = {
  method: string;
  origin: string | null;
  secFetchSite: string | null;
  /** The canonical origin from configuration (APP_BASE_URL). */
  allowedOrigin: string;
  /**
   * The origin the request was actually addressed to (derived from the Host header). A request whose Origin
   * equals this is same-origin by definition, whatever host the operator used to reach the app (127.0.0.1,
   * a LAN address, a reverse proxy). Without this, every write is rejected for anyone who is not on the exact
   * configured hostname.
   */
  requestOrigin?: string | null;
};

type ParsedOrigin = { protocol: string; host: string; port: string };

function parseOrigin(raw: string): ParsedOrigin | null {
  try {
    const url = new URL(raw);
    return {
      protocol: url.protocol,
      host: url.hostname.toLowerCase(),
      port: url.port || (url.protocol === "https:" ? "443" : "80"),
    };
  } catch {
    return null;
  }
}

/**
 * Two origins are equivalent when they are identical, or when both name a loopback host with the same
 * protocol and port. `localhost` and `127.0.0.1` are the same machine, so a developer who opens the app on
 * one while APP_BASE_URL names the other must not be locked out of every mutating request — that 403 reads
 * to the user like a provider failure. Every non-loopback host still requires an exact match, so a
 * look-alike like `http://localhost:3000.evil.test` is rejected.
 */
function isEquivalentOrigin(candidate: string, allowed: string): boolean {
  if (candidate === allowed) return true;
  const a = parseOrigin(candidate);
  const b = parseOrigin(allowed);
  if (!a || !b) return false;
  if (a.protocol !== b.protocol || a.port !== b.port) return false;
  return LOOPBACK_HOSTS.has(a.host) && LOOPBACK_HOSTS.has(b.host);
}

/**
 * Safe methods always pass. For mutating methods a present Origin must match exactly. Without Origin, browsers
 * still send Sec-Fetch-Site: only same-origin or user-initiated ("none") pass; requests carrying neither header
 * come from non-browser clients, which cannot be driven by a victim's cookies.
 */
export function isAllowedOrigin(input: OriginCheckInput): boolean {
  if (SAFE_METHODS.has(input.method.toUpperCase())) return true;
  if (input.origin !== null) {
    if (isEquivalentOrigin(input.origin, input.allowedOrigin)) return true;
    return input.requestOrigin ? isEquivalentOrigin(input.origin, input.requestOrigin) : false;
  }
  if (input.secFetchSite === null) return true;
  return input.secFetchSite === "same-origin" || input.secFetchSite === "none";
}
