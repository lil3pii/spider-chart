import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Architecture rules from docs/ARCHITECTURE.md section 5.1 are enforced here.
// Exact module names go to `paths`; entries containing "*" go to `patterns` (gitignore-style globs).
// Both are needed: `paths` alone would silently ignore "@/lib/db/*" and disable the architecture rule.
const banImports = (modules, message) => ({
  "no-restricted-imports": [
    "error",
    {
      paths: modules.filter((m) => !m.includes("*")).map((name) => ({ name, message })),
      patterns: modules.filter((m) => m.includes("*")).map((group) => ({ group: [group], message })),
    },
  ],
});

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts", "scripts/**", "src/generated/**", "prisma/migrations/**", ".zwork/**", ".local/**"]),
  {
    // The scoring core is pure: no database, AI, HTTP or framework imports.
    files: ["src/lib/scoring/**"],
    rules: banImports(["@/lib/db/*", "@/lib/ai/*", "@/lib/http/*", "@/lib/services/*", "next/*", "pg", "@prisma/*"],
      "lib/scoring must stay pure (ARCHITECTURE.md 5.1)"),
  },
  {
    // Components never talk to the database.
    files: ["src/components/**", "src/app/**/*.tsx"],
    rules: banImports(["@/lib/db/*", "@/generated/*", "pg", "@prisma/*"], "UI code must not import database modules"),
  },
  {
    // No hard-coded user-facing strings in UI code (REQ-UI-04); use t() with src/messages/en.json.
    files: ["src/components/**/*.tsx", "src/app/**/*.tsx"],
    rules: { "react/jsx-no-literals": ["error", { noStrings: true, ignoreProps: true, allowedStrings: ["·", "/", "—"] }] },
  },
  {
    // Handlers must use the envelope helpers, not raw NextResponse.json (API_CONTRACTS.md section 5).
    files: ["src/app/api/**"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.object.name='NextResponse'][callee.property.name='json']",
        message: "Use ok()/fail() from @/lib/http/respond instead of NextResponse.json",
      }],
    },
  },
]);
