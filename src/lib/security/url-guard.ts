// Custom-provider base URL validation (D-82). The URL points at a user-supplied OpenAI-compatible
// API, so it is a server-side request forgery surface: only HTTPS on a public-looking hostname is
// accepted. Honest limitation: the hostname is checked textually — no DNS resolution happens here,
// so DNS rebinding to a private address is not prevented at this layer (documented in D-82).

const BLOCKED_HOST_SUFFIXES = [".local", ".internal", ".home", ".lan", ".localdomain", ".invalid", ".localhost"];
const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;

export class InvalidBaseUrlError extends Error {}

/**
 * Validates and normalizes a custom provider base URL. Returns the normalized HTTPS URL
 * (no trailing slash). Throws InvalidBaseUrlError with a safe, user-presentable message.
 */
export function validateCustomProviderBaseUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new InvalidBaseUrlError("The base URL is not a valid URL");
  }
  if (parsed.protocol !== "https:") throw new InvalidBaseUrlError("The base URL must use HTTPS");
  const host = parsed.hostname.toLowerCase();
  if (host.startsWith("[") || host.includes(":")) {
    throw new InvalidBaseUrlError("IPv6 addresses are not allowed for custom providers — use a public hostname");
  }
  if (host === "localhost" || host.endsWith(".localhost")) {
    throw new InvalidBaseUrlError("Localhost base URLs are not allowed for custom providers");
  }
  if (IPV4_LITERAL.test(host)) {
    throw new InvalidBaseUrlError("IP addresses are not allowed for custom providers — use a public hostname");
  }
  if (host.endsWith(".") || BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    throw new InvalidBaseUrlError("This hostname is not allowed for custom providers");
  }
  if (parsed.username || parsed.password) {
    throw new InvalidBaseUrlError("The base URL must not contain embedded credentials");
  }
  // Every OpenAI-compatible provider serves the API under a version prefix. A bare origin would make the
  // adapter call `https://host/models` instead of `https://host/v1/models`, which fails with a 404 that reads
  // to the user as "the provider could not be reached". Only a completely empty path is filled in: an
  // explicit path is always respected.
  const path = parsed.pathname.replace(/\/+$/, "");
  const normalizedPath = path === "" ? "/v1" : path;
  return `${parsed.origin}${normalizedPath}${parsed.search}`;
}
