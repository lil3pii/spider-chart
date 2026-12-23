import type { NextConfig } from "next";

// Security headers that are safe without per-request nonces. A strict CSP is added in Phase 10 (SECURITY.md T12).
// `unsafe-eval` is a development-only concession: React's dev runtime evaluates code to rebuild component
// stacks. The production build keeps the strict policy.
const isDev = process.env.NODE_ENV !== "production";

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // No floating dev-tools badge: it covered the tour card's buttons and leaked into screenshots.
  devIndicators: false,
  // Native module: must not be bundled.
  serverExternalPackages: ["@node-rs/argon2"],
  // Keep the vendor env shim (and the BETTER_AUTH_SECRET identifier inside it) out of client
  // bundles: better-auth's own client code reaches "@better-auth/core/env" and upstream ships
  // no browser condition. Server builds keep the real module. See src/lib/auth/better-auth-env-client.ts (D-67).
  turbopack: {
    resolveAlias: {
      "@better-auth/core/env": { browser: "./src/lib/auth/better-auth-env-client.ts" },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
