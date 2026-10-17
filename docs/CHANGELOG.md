# Changelog

## Phase 0 — Requirements baseline (2026-10-17)

- Added README and eleven supporting documents (requirements, phases, architecture, database, scoring rules, security, providers, API contracts, test strategy, technical decisions, changelog).
- Recorded 12 contradictions or ambiguities in the Master Prompt with resolutions (C-01..C-12) and 20 decisions (D-01..D-20).
- Added Zod 4 contract drafts under `src/contracts/` (syntax-checked only).
- Added scoring oracle and generated `docs/fixtures/scoring-fixtures.json`.
- Added `scripts/check-docs.mjs`.
- Dependencies added: none.

## Phase 1 — Project skeleton (2026-10-17) [implemented-unverified]

- Added Next.js 16 / React 19 / Tailwind 4 / TypeScript strict configuration, ESLint flat config with architecture rules (pure scoring core, no DB in UI, no raw `NextResponse.json`, no hard-coded UI strings), Vitest config.
- Added design tokens with automated WCAG contrast check (found and fixed 4 dark-mode field-color failures).
- Added envelope helpers, health endpoint, DB probe (`pg`), i18n resources, app shell and placeholder routes.
- Added unit tests for contracts, envelope and i18n (not yet run).
- Added secret-scan gate, `docker-compose.yml`, `.env.example`.
- Dependencies added (justification): next, react, react-dom (framework); zod (contracts, D-04); pg (health probe until Prisma in Phase 2); tailwindcss, @tailwindcss/postcss (styling); typescript, @types/*, eslint, eslint-config-next, vitest (quality gates).
- Deliberately NOT added yet: Prisma (Phase 2), Playwright (Phase 3), shadcn/ui helpers, Framer Motion (Phase 3/8) because nothing uses them yet (REQ-GEN-03).
