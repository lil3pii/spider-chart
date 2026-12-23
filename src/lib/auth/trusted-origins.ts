// Origins Better Auth will accept for cookie-authenticated calls (sign-in, sign-out, sign-up, reset).
//
// The bug this fixes: Better Auth trusts only APP_BASE_URL. A server started on another port therefore
// rejected every mutating auth call with `INVALID_ORIGIN` — sign-out returned 403, so the session was never
// destroyed and the button looked dead, and sign-up returned 403, which the form could only report as "the
// account could not be created". One cause, two symptoms.
//
// The first attempt gated this on NODE_ENV !== "production", which was wrong: `npm start` runs a production
// build, so the allowance never applied on the very setup that was broken.
//
// The rule now: the server always trusts its own listening port on a loopback host. That is not a loosening
// of the CSRF boundary — a loopback origin can only be reached by software on this machine, while a foreign
// site (http://evil.test, or a look-alike host such as http://localhost:3000.evil.test) is still rejected.
// A real deployment keeps APP_BASE_URL as its only externally reachable origin.

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "::1"];

export type TrustedOriginInput = {
  /** Canonical origin from configuration. */
  appBaseUrl: string;
  /** Port this server actually listens on, when the platform provides one (PORT). */
  port?: string | undefined;
};

/** The port a URL names, or "" when it uses the protocol default. */
function portOf(url: URL): string {
  if (url.port) return url.port;
  return url.protocol === "https:" ? "443" : "80";
}

/**
 * Every origin that should be trusted: the configured one, plus the same loopback hosts on the port this
 * process is really serving (which may differ from APP_BASE_URL when the app is started elsewhere).
 */
export function trustedOriginsFor({ appBaseUrl, port }: TrustedOriginInput): string[] {
  const origins = new Set<string>([appBaseUrl]);

  let base: URL;
  try {
    base = new URL(appBaseUrl);
  } catch {
    // A malformed APP_BASE_URL is rejected at startup; there is nothing reliable to derive from it.
    return [...origins];
  }

  const basePort = portOf(base);
  const servingPort = port && port.trim() !== "" ? port.trim() : basePort;
  const suffix = servingPort === "80" || servingPort === "443" ? "" : `:${servingPort}`;

  for (const host of LOOPBACK_HOSTS) {
    origins.add(`${base.protocol}//${host}${suffix}`);
    // Keep the configured port too, so both the declared and the actual address work side by side.
    if (basePort !== servingPort) {
      const baseSuffix = basePort === "80" || basePort === "443" ? "" : `:${basePort}`;
      origins.add(`${base.protocol}//${host}${baseSuffix}`);
    }
  }

  return [...origins];
}
