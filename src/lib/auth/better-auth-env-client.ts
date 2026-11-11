// Client-only replacement for "@better-auth/core/env" (decision D-67, docs/TECHNICAL_DECISIONS.md).
//
// Why: better-auth's client entry reaches the vendor's universal env shim through
// client/config.mjs -> utils/url.mjs -> `import { env } from "@better-auth/core/env"`.
// The upstream export ships no "browser" condition, so the whole shim - including the
// BETTER_AUTH_SECRET identifier - lands in client chunks. The shim is harmless in the
// browser (every getter resolves to undefined because Next only inlines NEXT_PUBLIC_* values),
// but bundle:scan (REQ-KEY-04) must keep failing on server-only identifiers.
//
// Behavior: only "env" is consumed by the client-reachable vendor graph; getBaseURL falls
// back to window.location.origin, which is what src/lib/auth/client.ts relies on. An empty
// object is behavior-identical to the shim in the browser: every lookup returns undefined.
//
// A missing export fails loudly at build time - extend this stub only if a future better-auth
// client version imports more of the env surface. Revisit when better-auth ships a browser
// condition upstream, then delete this file and the alias in next.config.ts.
export const env: Record<string, string | undefined> = {};
