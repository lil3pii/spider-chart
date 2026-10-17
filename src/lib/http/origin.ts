// CSRF defence for cookie-authenticated mutating requests (SECURITY.md T9): SameSite=Lax cookies plus an Origin check.
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export type OriginCheckInput = {
  method: string;
  origin: string | null;
  secFetchSite: string | null;
  allowedOrigin: string;
};

/**
 * Safe methods always pass. For mutating methods a present Origin must match exactly. Without Origin, browsers
 * still send Sec-Fetch-Site: only same-origin or user-initiated ("none") pass; requests carrying neither header
 * come from non-browser clients, which cannot be driven by a victim's cookies.
 */
export function isAllowedOrigin(input: OriginCheckInput): boolean {
  if (SAFE_METHODS.has(input.method.toUpperCase())) return true;
  if (input.origin !== null) return input.origin === input.allowedOrigin;
  if (input.secFetchSite === null) return true;
  return input.secFetchSite === "same-origin" || input.secFetchSite === "none";
}
