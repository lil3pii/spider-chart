# Spider Chart

AI-powered lifestyle tracking with transparent scoring, nested radar charts and a multi-provider AI chat.

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![Tests: Vitest](https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest&logoColor=white)
![AI replies: English and Persian](https://img.shields.io/badge/AI%20replies-English%20%26%20Persian-7C3AED)
[![Live Demo](https://img.shields.io/badge/Live_Demo-Visit-blue)](https://spider-chart-khaki.vercel.app)

![Spider Chart workspace: Aurora theme in dark mode, five tracked fields on the radar chart and the AI chat panel](docs/screenshots/workspace-dark.png)

Spider Chart turns a sentence about your day into scored, traceable progress. You write what you did in
English or Persian; an AI of your choice proposes which fields were affected; **the app's own deterministic
rules calculate every score** so each point on the radar can be traced back to what you actually said. Fields
nest into subfields (each with its own radar), daily tasks are a separate unscored checklist, and everything -
history, scores, memory - stays in your database whichever AI provider you connect.

**Highlights**

- **Transparent scoring:** day score, trend, confidence and weighted contribution, all explained in the UI.
- **Nested radar charts:** zoom and pan the chart, drill into subfields, see the strengths and weaknesses line.
- **Bring your own key:** OpenRouter, OpenAI and OpenAI-compatible providers; keys are encrypted server-side
  (AES-256-GCM, versioned master key) and never shown again.
- **Memory you control:** AI suggestions stay pending until you confirm them; only confirmed items are sent.
- **Daily tasks:** a small per-day checklist, kept separate from the radar. Ticking a task fills its row and
  lands a mark of your choice on the box: classic tick, popcorn, heart (in any colour), bat, spider, a blade
  slash that cuts the row in half, or a bomb with a burning fuse.
- **Guided tour** (now including the daily-tasks step) and **fourteen theme combinations** (seven identities,
  dark and light each), including **Cosmos**: deep space with a slow spiral galaxy turning around the chart.
- **Persian and English conversations:** the assistant replies in the language set on your profile; the
  interface itself is English in this version.

## Quick start

Requirements: Node.js 22+, npm, and PostgreSQL 17 (Docker is the easiest way; a native server works too).

```bash
git clone https://github.com/lil3pii/spider-chart.git
cd spider-chart
npm install                # also runs `prisma generate`
cp .env.example .env.local # then fill in the values below
npm run db:up              # PostgreSQL 17 in Docker on localhost:5432 (docker-compose.yml)
npm run db:deploy          # apply the committed migrations
npm run dev                # http://localhost:3000
```

The minimum `.env.local` (every variable is documented in [section 18](#18-environment-variables)):

| Variable | Value to use locally |
|----------|----------------------|
| `DATABASE_URL` | `postgresql://spider:spider_dev_password@localhost:5432/spider_chart` (matches `docker-compose.yml`) |
| `APP_BASE_URL` | `http://localhost:3000` |
| `BETTER_AUTH_SECRET` | 32+ random characters (`openssl rand -base64 32`) |
| `APP_ENCRYPTION_KEY` | 32 random bytes, base64: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |

Open http://localhost:3000, create an account, and add a few fields (for example Gym, Study, Sleep). The AI
chat needs your own provider key: add it under **Settings -> AI providers**, pick a model as default, then
describe your day in the chat and accept the proposals the assistant makes. Everything except the AI call
works without a key. Optional: `npm run db:seed` creates one login user from `SEED_USER_EMAIL` and
`SEED_USER_PASSWORD` (12+ characters) in `.env.local`.

On Windows without Docker, `start-dev.cmd` starts a bundled local PostgreSQL from `%USERPROFILE%\pg-local`
together with the dev server; `stop-dev.cmd` stops both. Production notes (SMTP, reverse proxy, backup and
restore, CSP) are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Useful commands: `npm run verify` runs every gate (docs, contrast tokens, secret scan, lint, typecheck, unit
and integration tests, production build, bundle scan); `npm test` runs Vitest; `npm run typecheck` and
`npm run lint` are the quick checks. Integration tests need a prepared test database:
`npm run test:db:prepare` once after `db:up`. Continuous integration runs the same gates on every push and
pull request: [.github/workflows/ci.yml](.github/workflows/ci.yml).

## Screenshots

| Workspace (Aurora, dark) | Cosmos: deep space with a galaxy ring |
|--------------------------|---------------------------------------|
| ![Workspace in the Aurora dark theme](docs/screenshots/workspace-dark.png) | ![Cosmos theme with the spiral galaxy ring around the radar chart](docs/screenshots/cosmos.png) |
| **Daily tasks (heart mark)** | **Tick mark picker in Settings** |
| ![Daily tasks window with a ticked task, a heart mark and the completion fill running through the row](docs/screenshots/daily-tasks.png) | ![Settings: seven tick marks with live previews and the heart colour choices](docs/screenshots/tick-styles.png) |
| **Chart zoom** | **Guided tour: daily-tasks step** |
| ![Radar chart zoomed in with the score ledger below it](docs/screenshots/chart-zoom.png) | ![Guided tour step 4 of 8, spotlight on the Daily tasks button](docs/screenshots/guided-tour-step.png) |
| **Seven theme identities** | **Workspace (light mode)** |
| ![Theme picker with all seven identities](docs/screenshots/themes.png) | ![Workspace in the Aurora light theme](docs/screenshots/workspace-light.png) |
| **Guided tour invitation** | **Mobile (375 px)** |
| ![Guided tour invitation anchored on the assistant avatar](docs/screenshots/guided-tour.png) | ![Workspace on a phone-sized viewport](docs/screenshots/mobile.png) |

### Demo video

[Watch the walkthrough (WebM, 1280x720, ~39 s)](docs/media/demo.webm): the Cosmos workspace and its galaxy
ring, zooming the radar chart, ticking a task with the heart mark, picking the bomb mark in Settings and
ticking a task with it. Any modern browser plays the file.

## Documentation map

The numbered sections below are the primary development reference: rules live in `docs/` and are linked as
they come up. Source code is never copied here; each file's path, purpose and status is recorded instead.
Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SCORING_RULES.md](docs/SCORING_RULES.md),
[docs/API_CONTRACTS.md](docs/API_CONTRACTS.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Changes are
recorded in [docs/CHANGELOG.md](docs/CHANGELOG.md).

## 1. Purpose

A personal system for logging daily activities in natural language (Persian or English), letting an AI
interpret them, scoring behavior by transparent deterministic rules, and showing progress on interactive
radar charts with nested subcharts. Users bring their own AI provider key.

## 2. Problem

Habit trackers either ask for rigid checkboxes or give opaque AI-generated scores. Spider Chart keeps
free-form input, but the **AI only proposes assessments; backend rules calculate scores** that the user can
review, correct and trace back to the original message.

## 3. Requirements and feature checklist

Full table with acceptance criteria: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) (60+ requirements, each with a phase).

| Area | Requirement IDs | Phase |
|------|-----------------|-------|
| Stack and skeleton | REQ-ARCH, REQ-UI-03, REQ-UI-04, REQ-GEN-06 | 1 |
| Database, auth, profile | REQ-DB, REQ-AUTH, REQ-PRO | 2 |
| Fields, hierarchy, radar | REQ-NST-01, REQ-CHT-01, REQ-SCR-02, REQ-SCR-04 | 3 |
| Detail panel, subcharts, scoring core | REQ-SID, REQ-NST-02, REQ-SCR-03, 05, 06, 07 | 4 |
| Providers and keys | REQ-PRV, REQ-KEY, REQ-MOD | 5 |
| Chat, memory | REQ-AIC, REQ-CHAT, REQ-MEM, REQ-SWT, REQ-SEC-02/03 | 6 |
| Scoring pipeline | REQ-SCR-01, 08, REQ-DB-02, REQ-ERR | 7 |
| Motion and customization | REQ-CHT-02, REQ-UI-01, 02 | 8 |
| Usage and cost | REQ-USE | 9 |
| Security review, release | REQ-SEC-01, REQ-PERF | 10 |

## 4. MVP scope

In scope: everything in phases 0 to 10. Deferred (designed for, not built): extra provider adapters beyond
OpenRouter plus one official adapter, custom OpenAI-compatible base URLs, auto-confirm policy, separate
analysis model, budgets and alerts, Persian UI localization, audit UI, MFA, data export. See
[REQUIREMENTS.md §2](docs/REQUIREMENTS.md).

## 5. Technical architecture

Modular monolith: Next.js 16 (App Router, TypeScript) full stack, PostgreSQL with Prisma 7, Zod 4
contracts, Tailwind and shadcn/ui, Framer Motion, Vitest and Playwright. One deployable, strict internal
layers (route handler, service, repository), a pure scoring core. Reasons, alternatives and failure modes:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Decisions: [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md).

## 6. Folder and file structure

Target structure (full tree in [ARCHITECTURE.md §5.2](docs/ARCHITECTURE.md)). Current files:

| Path | Purpose | Status |
|------|---------|--------|
| `README.md` | Primary reference | complete |
| `docs/REQUIREMENTS.md` | Requirements with acceptance criteria | complete |
| `docs/PHASES.md` | Phase plan, exit criteria, ordering fixes | complete |
| `docs/ARCHITECTURE.md` | Architecture and failure modes | complete |
| `docs/DATABASE.md` | Data model, indexes, migration plan | complete |
| `docs/SCORING_RULES.md` | Deterministic scoring rules and examples | complete |
| `docs/SECURITY.md` | Threat model, key management, verification plan | complete |
| `docs/API_PROVIDERS.md` | Provider adapter contract and plan | complete |
| `docs/API_CONTRACTS.md` | Endpoint and envelope contracts | complete |
| `docs/TEST_STRATEGY.md` | Test plan | complete |
| `docs/TECHNICAL_DECISIONS.md` | Decisions, contradictions, limitations | complete |
| `docs/CHANGELOG.md` | Change history | complete |
| `docs/DESIGN_SYSTEM.md` | Tokens, component notes, responsive rules | complete |
| `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.mts`, `postcss.config.mjs` | Tooling configuration | implemented; lint and typecheck pass |
| `docker-compose.yml`, `.env.example` | Development database and env template | implemented-unverified |
| `src/app/` (layout, home, login, register, profile, settings, tokens.css, globals.css) | App shell and honest placeholder pages | implemented-unverified (tokens verified) |
| `src/app/api/health/route.ts`, `src/lib/http/*`, `src/lib/db/health.ts` | Health endpoint and envelope helpers | implemented-unverified (envelope logic smoke-tested) |
| `src/components/ui/*`, `src/lib/i18n/t.ts`, `src/messages/en.json` | UI primitives and localization resources | implemented-unverified |
| `tests/unit/*.test.ts` | Contract, envelope and i18n tests | written, not run |
| `scripts/check-contrast.mjs`, `scripts/scan-secrets.mjs` | Token contrast and secret scan gates | complete (both pass) |
| `docs/fixtures/scoring-fixtures.json` | Expected scoring values (generated by the oracle) | complete |
| `scripts/oracle/reference_scoring.py` | Independent scoring oracle | complete |
| `scripts/check-docs.mjs` | Documentation consistency check | complete |
| `src/contracts/*.ts` | Zod contracts (envelope, fields, scoring, AI turn, providers, chat, account) | implemented-unverified (syntax-checked only) |
| `prisma/schema.prisma`, `prisma.config.ts`, `prisma/seed.ts` | Data model, Prisma 7 config, dev seed | verified by owner (Phase 2) |
| `prisma/migrations/*` | Committed migration history: baseline and database rules | baseline generated by script, not yet executed against PostgreSQL (see D-52); rules proven by the owner's earlier run |
| `src/lib/auth/*`, `src/lib/email/transport.ts`, `src/app/api/auth/[...all]/route.ts` | Better Auth with Argon2id, session helpers, email outbox | implemented-unverified (spike test written) |
| `src/lib/http/{handler,errors,origin}.ts`, `src/lib/services/profile.ts`, `src/app/api/v1/{profile,settings}/route.ts` | Authenticated API wrapper, profile and settings API | implemented-unverified |
| `src/components/{auth,profile}/*`, `src/app/{login,register,forgot-password,reset-password,profile}/page.tsx` | Auth and profile UI | implemented-unverified |
| `tests/unit/*`, `tests/integration/*` | Unit tests; database and auth integration tests (skipped without `.env.local`) | written, not run |
| `src/lib/scoring/*` | Pure scoring core (entry, trend with cap, rollup, tree) | implemented; pure logic run against all fixtures with a minimal runner (see status) |
| `src/lib/fields/*`, `src/lib/chart/geometry.ts`, `src/lib/time.ts` | Hierarchy rules, palette, radar geometry, time helpers | implemented; pure logic run with a minimal runner |
| `src/lib/services/{fields,snapshots,radar}.ts`, `src/app/api/v1/{fields,chart}/**` | Field CRUD, snapshot rebuild, radar API | implemented-unverified |
| `src/components/{chart,fields,workspace}/*`, `src/app/page.tsx` | Radar chart, sidebar, field form, workspace | implemented-unverified |
| `tests/integration/{fields-api,radar}.test.ts`, `tests/unit/{scoring,fields-tree,chart-geometry,time,architecture-lint}.test.ts` | Phase 3 tests | written; pure ones run with a minimal runner, the rest not run |
| `src/lib/services/{activities,history,notes,entries,idempotency}.ts`, `src/lib/http/idempotency.ts`, `src/lib/fields/expectation.ts` | Manual logging, trend and entries read models, notes, idempotency, expectation rules | implemented-unverified (pure parts run) |
| `src/app/api/v1/{activities,notes,fields/[id]/{entries,trend,notes}}/**` | Phase 4 API | implemented-unverified |
| `src/components/{fields/FieldDetailPanel,fields/ManualLogForm,fields/NotesSection,chart/TrendChart,workspace/*}`, `src/app/{page,loading,error}.tsx` | Detail panel, subcharts, server-driven workspace | implemented-unverified |
| `src/lib/crypto/keys.ts`, `src/instrumentation.ts` | Key encryption (AES-256-GCM, rotation), boot check | implemented; unit tested here (9 tests) |
| `src/lib/auth/better-auth-env-client.ts` + `next.config.ts` resolveAlias | Client-only stub keeping the vendor env shim (and its `BETTER_AUTH_SECRET` identifier) out of client chunks (D-67) | implemented; bundle:scan passes |
| `src/lib/ai/{errors.ts,adapters/openrouter.ts,adapters/registry.ts}` | Typed provider errors, OpenRouter adapter, adapter registry | implemented; unit tested here (24 tests) |
| `src/lib/services/{connections,models,provider-errors}.ts`, `src/lib/http/rate-limit.ts`, `src/app/api/v1/providers/**` | Connections, model registry, rate limits, provider API | implemented-unverified |
| `src/components/providers/*`, `src/app/settings/page.tsx` | Key management UI | implemented-unverified |
| `scripts/scan-bundle.mjs` | Client bundle secret scan: key patterns, server-only identifiers and configured env values (runs after build) | implemented; passes, mutation-checked |
| `src/lib/theme/appearance.ts`, `src/lib/chart/animation.ts` | Color/contrast math for customization, pure radar morph interpolation | implemented; unit tested (12 tests) |
| `src/app/tokens.css` (fourteen theme × mode systems: Aurora, Ember, Mist, Nebula, Sakura, Coast, Cosmos × Dark/Light), `src/components/settings/ThemePicker.tsx`, `src/components/ui/GitHubFooter.tsx`, `src/components/ui/Drawer.tsx` | Theme identities in production: multi-level token systems, theme picker, GitHub footer, mobile drawer | implemented; tokens:check verifies 700 pairs across all 14 combinations; browser matrix passes 14/14 |
| `src/components/tasks/TickGlyphs.tsx`, `src/components/settings/TickStylePicker.tsx`, `src/components/chart/GalaxyRing.tsx` | Daily-task tick marks (check, popcorn, heart, bat, spider, slash, bomb) with per-style box skins and animations; settings picker with live previews and heart colour; Cosmos galaxy ring around the radar (annulus-masked, animated) | implemented; browser-verified (tick styles, heart colour, galaxy layer, settings save, tour step 4 of 8) |
| `scripts/theme-matrix-check.mjs` | Playwright check of all fourteen theme/mode combinations: attributes, distinct atmospheres, live numeric WCAG contrast (body text and primary buttons) | implemented; 14/14 pass |
| `src/components/settings/AppearanceSettings.tsx`, `src/components/ui/Drawer.tsx` | Appearance form (theme, colors, font, motion) and the mobile drawer | implemented; browser-verified |
| `src/contracts/usage.ts`, `src/lib/services/usage.ts`, `src/app/api/v1/usage/**`, `src/app/usage/page.tsx` | Usage and cost dashboard: records and summary with read-time estimates from the versioned price table (D-71) | implemented; integration tested; page browser-verified (empty state) |
| `scripts/responsive-check.mjs` | Playwright check of the 375/768/1440 layouts and the reduced-motion paths (uses the local Chrome channel) | implemented; 13 checks pass |
| `tests/integration/{providers-api,openrouter-live}.test.ts` | Provider integration tests; opt-in live test (requires `OPENROUTER_LIVE_TESTS=1`) | written, not run |
| `src/lib/scoring/plan.ts` | Assessment rules shared by manual logging and the AI path | implemented; unit tested here (7 tests) |
| `src/lib/ai/{prompt,context,json,orchestrator,proposals}.ts` | Prompt, bounded context, JSON extraction, one-repair orchestrator, proposal builder | implemented; prompt, context, JSON and proposals tested here (18 tests), orchestrator written for your machine |
| `src/lib/services/{chat,memory}.ts`, `src/app/api/v1/{chat,conversations,memory}/**` | Chat pipeline, conversations, memory API | implemented-unverified |
| `src/components/{chat,memory}/*`, `src/app/memory/page.tsx` | Chat panel and memory page | implemented-unverified |
| `tests/unit/{orchestrator,ai-pure,plan}.test.ts`, `tests/integration/{chat-api,memory-api}.test.ts` | Phase 6 tests | pure ones run here; the rest written, not run |
| `src/lib/services/{confirm,scores,entry-writer,stored-turn}.ts`, `src/app/api/v1/{ai-turns,scores}/**` | Atomic confirmation, score review (correct, reject, flag, trace), shared entry writer | implemented-unverified |
| `src/components/fields/EntryActions.tsx`, chat accept/reject in `ChatPanel.tsx` | Review UI | implemented-unverified |
| `tests/integration/{confirm-api,scores-api,ai-fixtures}` | Phase 7 tests incl. fault injection and concurrency | written, not run |
| `.10x/` | Role decision logs and handoff state | complete |

## 7. AI provider integration

Adapter per provider behind one `AIProviderAdapter` interface; OpenRouter and OpenAI are implemented
(second official adapter, REQ-PRV-01 complete at the contract level — D-72). Anthropic and Gemini are
documented as incremental. Details: [docs/API_PROVIDERS.md](docs/API_PROVIDERS.md). Contract:
`src/contracts/providers.ts`.

## 8. API key storage

Encrypted at rest with AES-256-GCM (per-row associated data, key version), master key from the environment,
decrypted only server-side, never returned after save. Details: [docs/SECURITY.md §3](docs/SECURITY.md).

## 9. AI response contract

Versioned `AiTurnResultV1` (`src/contracts/ai-turn.ts`): reply, detected activities, affected fields,
subfield events, proposed assessments, missing information, notes and memory suggestions, warnings.
Invalid output is never confirmed; at most one logged repair attempt.

## 10. Scoring logic

Daily score `10 × difficultyFactor × effort`, difficulty factor 0.80 to 1.00; trend is a 7-day half-life
weighted mean; parents roll up children without double counting. Rules, fairness table and worked examples:
[docs/SCORING_RULES.md](docs/SCORING_RULES.md).

## 11. Data model

Entities, constraints, indexes, retention and migration plan: [docs/DATABASE.md](docs/DATABASE.md).

## 12. Internal API contracts

Envelope `{ status, message, data, error }`, `/api/v1` endpoints, error catalogue, rate limits:
[docs/API_CONTRACTS.md](docs/API_CONTRACTS.md).

## 13. Activity pipeline

Message, idempotent store, bounded context, adapter call, validation, backend scoring, user confirmation,
snapshot update, chart animation: [ARCHITECTURE.md §5.3](docs/ARCHITECTURE.md).

## 14. Parent fields and subfields

Unlimited user-defined tree (default depth 5, 100 fields per user), stable ids, archive instead of delete,
rollup with explicit weights: [SCORING_RULES.md §6](docs/SCORING_RULES.md).

## 15. Security, privacy and memory

Threat model, controls and tests: [docs/SECURITY.md](docs/SECURITY.md). Memory has six categories stored in the
app database, independent of provider and key; model guesses stay `pending` until confirmed.

## 16. Development phases

Phases 0 to 10 with exit criteria: [docs/PHASES.md](docs/PHASES.md). A phase passes only when its criteria are
verified by recorded command output; otherwise it is reported as `implemented-unverified`.

## 17. Commands

| Command | Works now | Purpose |
|---------|-----------|---------|
| `node scripts/check-docs.mjs` | yes | Documentation consistency (Phase 0 gate) |
| `python3 scripts/oracle/reference_scoring.py` | yes | Regenerate scoring fixtures |
| `npm run tokens:check` / `npm run secrets:scan` / `npm run docs:check` | yes (Node only) | Static gates |
| `npm install` | yes (lockfile in sync, verified by `npm ci --dry-run`) | Install dependencies from package-lock.json |
| `npm run db:up` | needs Docker | Start development PostgreSQL |
| `npm run db:reset` / `db:status` / `db:deploy` | needs Docker database | Rebuild a development database from the committed migrations / show status / apply on an existing one |
| `npm run db:migrate` | after editing `schema.prisma` | Generate a new migration (review it, then commit the folder) |
| `npm run db:seed` | optional | Create one login user from `SEED_USER_EMAIL` / `SEED_USER_PASSWORD` |
| `npm run bundle:scan` | after `npm run build` | Scan the client bundle for secrets and server-only identifiers |
| `node scripts/responsive-check.mjs` | with `npm run dev` running and a local Chrome | Verify the 375/768/1440 layouts and the reduced-motion paths (screenshots in `.local/responsive/`) |
| `node scripts/theme-matrix-check.mjs` | with a running server and a local Chrome | Verify all fourteen theme × mode combinations with live numeric contrast |
| `node scripts/e2e-critical-flows.mjs` | with a running server (dev or `next start`) and a local Chrome | 14 critical user flows end to end |
| `node scripts/openrouter-roundtrip.mjs` | needs `OPENROUTER_API_KEY` + `OPENROUTER_TEST_MODEL` (a `:free` model) in `.env.local` and a running server | One real round trip: prove-free → chat → proposal → confirm → chart → replay without duplicates; minimal provider calls; never prints the key |
| `npm run dev`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run verify` | after `npm install` | Application workflow; `verify` runs every gate |

### Database setup (migrations are committed)

```
npm install                  # also runs `prisma generate`
npm run db:up                # PostgreSQL in Docker
# .env.local must contain DATABASE_URL, APP_BASE_URL, BETTER_AUTH_SECRET (32+ chars), see .env.example
npm run db:reset             # development only: drops the database, applies prisma/migrations (baseline + constraints), then runs prisma/seed.ts
                             #   (the seed needs SEED_USER_EMAIL and SEED_USER_PASSWORD in .env.local; on a new database without those use `npm run db:deploy`)
npm run db:status            # should say the database schema is up to date
npx prisma migrate dev       # must report that the schema is already in sync (drift check)
npm run verify               # runs every gate, including integration tests and the auth spike
```

The auth spike wrote `.local/spike-auth-report.json` (2026-11-11): Argon2id accepted, sign-out revokes and
hard-deletes the session, reset tokens stored hashed (R-05 fixed, D-68).

## 18. Environment variables

Names only; real values go in `.env.local` (git-ignored). Template: `.env.example` (Phase 1).

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string |
| `APP_BASE_URL` | Public base URL (origin checks, email links) |
| `BETTER_AUTH_SECRET` | Auth library signing secret (decision D-05) |
| `APP_ENCRYPTION_KEY` | **Required.** Base64, exactly 32 bytes; master key for provider keys. The server refuses to start without it. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `APP_ENCRYPTION_KEY_VERSION` | Integer identifying the active master key |
| `APP_ENCRYPTION_KEY_PREVIOUS`, `APP_ENCRYPTION_KEY_PREVIOUS_VERSION` | Optional: the previous key and version, for rotation |
| `OPENROUTER_API_KEY`, `OPENROUTER_TEST_MODEL`, `OPENROUTER_LIVE_TESTS=1` | Optional: the live adapter tests run only with a real key AND the explicit flag; without the flag `npm run test`/`npm run verify` stay network-free |
| `EMAIL_TRANSPORT` | `outbox` (development), `smtp` (production), or `none` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `EMAIL_FROM` | with `EMAIL_TRANSPORT=smtp`: relay connection for password-recovery emails (D-75); values never in logs |
| `AI_REQUEST_TIMEOUT_MS` | Provider call timeout, default 30000 |
| `MODEL_CACHE_TTL_SECONDS` | Model list cache, default 21600 |
| `LOG_LEVEL` | Logging verbosity |
| `SEED_USER_EMAIL`, `SEED_USER_PASSWORD` | Optional dev seed user (password 12+ characters) |

## 19. Feature status

Vocabulary: not implemented, in progress, complete, affected by bug, implemented-unverified.

| Feature | Status |
|---------|--------|
| Requirements, architecture, scoring rules, security, DB design, API contracts (docs) | complete (docs:check passes) |
| Zod contracts | implemented-unverified (syntax-checked; not type-checked against zod, registry unreachable in build sandbox) |
| Phase 1 skeleton (config, shell, placeholder routes, health endpoint, tokens, i18n, tests) | verified (2026-11-11): install, lint, typecheck, vitest, build and bundle:scan pass; browser layout checks at 375/768/1440 px still pending (Phase 8) |
| Phase 2 database schema, migration, registration, login, logout, password reset, protected pages, profile page and API | verified (2026-11-11): auth, profile and db-constraints integration tests executed against a disposable database and passed; migrations applied with `migrate deploy` and confirmed up to date; R-05 fixed the same day (D-68): reset identifiers stored hashed, regression tests added |
| Scoring core | implemented. All 32 unit tests (fixtures F1-F12, properties, rollup) passed here under a minimal stand-in runner, not real vitest; mutation checks of the cap and the difficulty floor were caught |
| Fields and main chart (Phase 3: field CRUD, hierarchy rules, radar with loading/error/empty/no-data states) | implemented; fields-api and radar integration tests passed (2026-11-11); browser and 375/768/1440 px checks still pending (Phase 8) |
| Phase 4: detail panel, subchart navigation with breadcrumb, weighted-contribution breakdown, trend chart (day/week/month), manual logging, entries list, settings history, notes | implemented; activities, history and radar integration tests passed (2026-11-11). Entries list shows the latest 20 only |
| Phase 5: OpenRouter adapter, key encryption and rotation, connection management (add, test, rename, replace, delete), model registry, default model with switch notice | implemented; providers-api integration tests passed (2026-11-11); bundle:scan passes with the client-only vendor-env stub (D-67); no real OpenRouter request yet; the second official adapter is still missing (REQ-PRV-01 partial) |
| Phase 6: AI chat (proposals with backend preview scores, one repair, idempotent send and retry), bounded context by breadth, memory with pending suggestions, conversations API, usage record per call | implemented; chat-api and memory-api integration tests passed (2026-11-11); **no real round trip with a real model yet** |
| Phase 7: confirm or reject AI proposals (atomic, idempotent), real activities and scores from them, correct, reject, flag and trace scores, trends rebuilt consistently | implemented; confirm-api and scores-api integration tests (fault injection, concurrency, reconstruction) passed (2026-11-11) |
| Phase 8: chart shape animation, subchart transitions, collapsible sidebar and mobile drawer, theme/font/color customization with persistence, reduced-motion support | implemented and browser-verified (2026-11-11): 13/13 Playwright checks pass at 375/768/1440 px (screenshots in `.local/responsive/`); customization persists after refresh; settings colors are validated server-side for contrast. Chart morph is covered by unit tests and runs on every real data change; frame-by-frame smoothness was not automatically asserted |
| Phase 9: usage and cost dashboard (`/usage`, `/api/v1/usage/records`, `/api/v1/usage/summary`) | implemented (2026-11-11): records and summary with provider/model/range filters, per-user isolation, actual provider costs vs read-time estimates from the price table labeled separately, unknown when no pricing source exists; integration tested with fixtures; page browser-verified. Rows with real provider-reported costs appear as soon as real AI calls happen (none yet — the live round trip is still pending) |
| Second official provider adapter (OpenAI, REQ-PRV-01) | implemented (2026-11-11, D-72): connection validation, model listing, chat with structured-output flag kept `unknown` until a real verified round trip, typed error mapping; opt-in live test added. Unit-tested (10 tests); a real OpenAI request still needs an owner-configured key |
| Phase 10A: Aurora design baseline in production (three themes × Dark/Light, ambient background, radar v3 treatment, typography, GitHub footer) | implemented (2026-11-12); the owner approved the Design Baseline v3 direction and all three identities after reviewing production screenshots; final per-page/responsive visual acceptance is still pending the owner's review of the running app. tokens.css now carries fourteen coordinated systems (seven identities × Dark/Light, see CHANGELOG); `tokens:check` verifies 700 contrast pairs; `theme-matrix-check.mjs` 14/14 with live numeric contrast; production-build screenshots at 375/768/1440 in `.local/audit/` |
| Phase 10 critical-flow E2E (`scripts/e2e-critical-flows.mjs`) | implemented (2026-11-12): registration, UI login, session persistence, protected redirect, field creation, nested navigation, manual logging + score display, theme persistence, reduced motion, usage page, mobile drawer and logout — 14/14 pass against the production build. Found and fixed the settings-save bug, the P2002 lazy-row race and the missing data-font/data-reduced-motion attributes |
| Phase 10 release readiness: production SMTP email, CSP, backup/restore rehearsal, security classification | implemented (2026-11-12): SMTP transport tested over a real handshake (D-75, 2/2); CSP enforced on every route with E2E green (D-76, inline-script residual documented as CSP-1); pg_dump→pg_restore rehearsal with identical counts, constraints and migrations (DEPLOYMENT §10); SECURITY §11 classifies Critical (none), Release blockers (OpenRouter live only) and Accepted limitations; regression run shows non-test data unchanged around a full verify |
| Provider-change data preservation (owner-approved test) | implemented (2026-11-12): `provider-switch-preserves-data.test.ts` seeds field + scored activity + conversation + memory, replaces the key and switches the default provider; all rows survive unchanged (1/1, part of `npm run verify`). Closes the verification gap recorded in SECURITY §11.3 |
| Daily-task tick marks, completion fill, Cosmos theme with the galaxy ring, guided-tour tasks step (2026-12-23) | implemented and browser-verified: 89/89 checks covering all seven tick styles, animations only on a fresh tick, row fill, heart colour, galaxy layer visible only in Cosmos with rotation/twinkle, settings save and tour step 4 of 8; `theme-matrix-check.mjs` 14/14; `tokens:check` 700 pairs; settings API integration tests added |
| Daily-task tick marks, completion fill, Cosmos theme with the galaxy ring, guided-tour tasks step (2026-12-23) | implemented and browser-verified: 89/89 checks covering all seven tick styles, animations only on a fresh tick, row fill, heart colour, galaxy layer visible only in Cosmos with rotation/twinkle, settings save and tour step 4 of 8; `theme-matrix-check.mjs` 14/14; `tokens:check` 700 pairs; settings API integration tests added |

## 20. Known bugs and decisions

One gate bug found and fixed (2026-11-11): better-auth's client code pulled the vendor env shim into
client chunks, so `bundle:scan` failed on the `BETTER_AUTH_SECRET` identifier. Fixed at the dependency
boundary with a client-only stub alias (D-67); the scanner was not weakened and now also fails on
configured env values in client assets. R-05 was also fixed the same day (D-68): the supported
`verification.storeIdentifier` option stores reset identifiers as SHA-256 digests, so raw tokens never
reach the database (regression tests in `tests/integration/reset-token-hash.test.ts`). Open questions for the owner (OQ-01 to OQ-04) are in
[SCORING_RULES.md §10](docs/SCORING_RULES.md). Contradictions found in the Master Prompt and their
resolutions: [TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md). Environment limitation L-03: the build sandbox
cannot reach the npm registry.

## 21. Recent changes

See [docs/CHANGELOG.md](docs/CHANGELOG.md).
