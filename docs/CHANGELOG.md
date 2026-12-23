# Changelog

## Daily tasks tick marks, completion fill, Cosmos theme with a galaxy ring, tour task step (2026-12-23)

- **Tick marks (Settings -> Appearance):** `UserSettings.taskTickStyle` (check, popcorn, heart, bat, spider,
  slash, bomb; migration `20261223190000_cosmos_theme_task_tick_styles`) and `taskHeartColor`. Every mark is
  hand-drawn SVG (no emoji) with its own box skin and entrance animation: the classic tick draws in and bursts;
  popcorn pops out of a striped bucket; a heart beats once in the chosen colour; a bat swoops in against a
  midnight-moon box; a spider drops on a thread and keeps a slow sway; a bomb drops in with a flickering fuse;
  `slash` cuts the whole task row in half across the middle and strikes the title through. Animations play only
  on a fresh tick (`.task-fresh`, 1.5 s) - rows that were already done when the window opens stay still.
- **Completion fill:** ticking a task runs a soft gradient fill through the row from the start edge with a
  leading glow and a one-shot sheen; it reverses when a task is unticked.
- **Settings picker:** `TickStylePicker` shows seven option cards with live vector previews (hover/selected
  replay the animation), plus six heart-colour swatches and a custom #RRGGBB field.
- **Cosmos theme (7th identity, Dark + Light):** deep-space palette (starlight periwinkle, violet, galaxy gold)
  added to `tokens.css`; tokens:check now covers 700 pairs across 14 combinations and the browser matrix 14/14.
- **Galaxy ring (`GalaxyRing`, Cosmos only):** four spiral arms with bright spines, a blurred dust ring, 52
  twinkling stars and 6 cross flares, masked to an annulus outside the radar ring and its labels so the plot
  stays clean; arms turn in 190 s, dust drifts the other way in 320 s; `pointer-events: none`; stops under
  reduced motion. Hidden in the other six identities; the default dashed orbit is hidden under Cosmos.
- **Guided tour:** new step 4 of 8 ("Tick something off for today") spotlighting the Daily tasks button;
  tour copy regenerated (`.local/gen-tour-copy.mjs`).
- **API/contracts:** `settingsSchema` carries `taskTickStyle` and `taskHeartColor`; `toSettingsDto` returns
  them; integration tests cover round-trip, defaults and rejection of unknown styles/colours.
- **Media and docs:** README gallery now shows Cosmos, the tick picker and the heart-ticked task; screenshots
  `cosmos.png` and `tick-styles.png` added; demo video re-recorded (Cosmos + zoom + heart tick + picking the
  bomb mark + bomb tick); docs/DESIGN_SYSTEM.md, DATABASE.md and API_CONTRACTS.md updated.

## Publishing preparation (2026-12-23)

- **README:** new hero (badges, description, highlights), Quick start (Docker PostgreSQL, required `.env.local`
  values, Windows `start-dev.cmd`), a Screenshots gallery, a demo video link and a documentation map. All 21
  required development-reference sections are kept; stale counts were corrected (twelve theme/mode systems,
  600 contrast pairs, 12/12 browser matrix).
- **Media:** `docs/screenshots/` (workspace dark and light, daily tasks, chart zoom, guided tour invite and
  first step, theme picker, 375 px mobile) and `docs/media/demo.webm` (1280x720, ~15 s: workspace, chart zoom,
  adding and ticking a task). Captured from a local demo account with seeded fields and ten days of activities.
- **CI:** `.github/workflows/ci.yml` runs on push to `main`, pull requests and manual dispatch with a
  PostgreSQL 17 service: `npm ci`, docs/tokens/secrets gates, lint, typecheck, `test:db:prepare`, tests,
  production build and bundle scan. Disposable CI-only secrets live in the workflow env.
- **Git hygiene:** history rewritten once more with `git filter-repo --replace-text` to drop the local Windows
  user path from older commits (the launchers now use `%USERPROFILE%`); publishing scan reports 0 findings in
  tracked files and in the full history. Backup bundles kept outside the repository.
- **Fixes found while capturing the screenshots:**
  - Login, registration and sign-out now do a full page load, so the root layout re-renders the signed-in
    theme attributes (previously the workspace opened in the anonymous login page's colours until a reload).
  - `GuidedTour` no longer reads `window.innerWidth`/`innerHeight` during render; it uses fixed fallbacks until
    the measuring effect runs, removing a React hydration mismatch on `/?tour=1` and the dev error badge.
  - `next.config.ts`: `devIndicators: false` (the floating dev badge covered the tour card and appeared in
    screenshots).
  - `docs/SECURITY.md`: ten stray control bytes from broken escapes (`\a`, `\b`, `\r`, `\t`) repaired to the
    letters they replaced (`auth-spike`, `bundle:scan`, `authed()`, `ai-pure`, `reset-token-hash`, `resetTokenStoredInPlaintext`,
    `tokens:check`, `theme-matrix-check`, `tests/integration`); git treats the file as text again.
- **Metadata:** `package.json` gained `homepage`, `repository`, `bugs` and `keywords`; `.gitattributes` marks
  binaries and keeps `.cmd` launchers CRLF. No license file yet - the owner has to choose one.

## Daily tasks window (2026-12-23)

- **New table `DailyTask`** (migration `20261223120000_daily_tasks`): userId, localDate, title (<=200), done,
  completedAt; index on (userId, localDate); cascade on user delete. Unscored — separate from fields and the radar.
- **API:** `GET /api/v1/tasks?date=YYYY-MM-DD` returns `{ date, items }` oldest first; `POST /api/v1/tasks`
  adds a task to a day; `PATCH /api/v1/tasks/{id}` ticks it done or back (completedAt is set or cleared only when
  the tick changes), renames it or moves it to another day; `DELETE /api/v1/tasks/{id}` removes it. Owner-only.
  Strict contracts in `src/contracts/tasks.ts`; service in `src/lib/services/tasks.ts`.
- **UI:** "Daily tasks" button in the chart header opens a small window (`DailyTasksDialog`) with a day picker,
  a Today shortcut, the list of that day's tasks and an add form. After a task is added, its checkbox sits in
  front of it; the checkbox has hover glow, a pressed state, a focus ring and a checked state filled with the
  theme gradient — the tick draws itself in, the box pops and a ring bursts out (CSS in globals.css, honours
  reduced motion). Ticking is optimistic; a version counter keeps an in-flight list request from overwriting
  a mutation that happened meanwhile.
- **Root fix found on the way:** with a custom primary color the layout stored `--on-primary` as hex, which made
  every `hsl(var(--on-primary))` invalid (and the tick invisible). It is now stored as an HSL triplet like the
  theme tokens; the settings preview does the same.
- **Tests:** `tests/integration/tasks-api.test.ts` (6 tests) covers auth, per-day listing, ordering,
  validation, tick/untick with completedAt, rename, delete and cross-user isolation.

## Rounds 8-11 — theme identities, depth, real zoom, guided tour, scoring-v2, auth origins (recovered 2026-12-23)

These changes were lost when an accidental `git filter-repo --force` reset discarded uncommitted edits.
The code was restored from the pre-reset build's source maps and compiled stylesheet; the scoring oracle
and fixtures were regenerated and the tests realigned to the recovered rules.

- **Three more theme identities:** `nebula`, `sakura` and `coast` (Dark + Light each — 12 combinations), each
  with its own palette, gradient ramp and glow. `tokens:check` (600 pairs / 12 combinations) and the browser
  theme matrix (12/12) pass.
- **Depth, colour and motion:** `.float-panel` suspension carried by light (halo + floor pool, no drifting
  container), chart stage aura and orbit, radar glow and draw-in, `.lift`, `.sheen`, `.reveal`,
  sticky `.quick-bar` chips for jumping to a field, sticky composer.
- **Assistant avatar:** the face above the chat composer; white sclera, pupils that follow the pointer,
  a slow blink, and a rest gaze for touch and reduced motion.
- **Chart camera:** zoom and pan change the `viewBox` (a true re-render, not a CSS scale); wheel zoom,
  pointer-drag pan with a move guard, reset. One ring per point on the 0..10 scale; fields without data
  sit on the neutral baseline as hollow markers; the score table became a clickable ledger list.
- **Guided tour:** invite anchored on the chat avatar, four blur panes with a spotlight ring, keyboard
  navigation, non-blocking (page controls stay clickable), persisted in `UserSettings.tourCompletedAt`
  through `POST /api/v1/tour/complete`; replay from Settings via `/?tour=1`.
- **scoring-v2:** neutral baseline 5, settling weight (`SETTLING_DAYS = 5`), the 1.5 daily drop cap, and
  the chart scale opening only when every drawn value is pinned at the top; a user-stated miss counts even
  when nothing was scheduled (manual log, correction, accepted proposal); prompt v3 with dated assessments
  and "misses are real scores"; the Python oracle, the fixtures and `docs/SCORING_RULES.md` updated.
- **Auth origins:** the server also trusts the loopback hosts on the port it actually serves (`PORT`), so a
  dev server on another port no longer gets `INVALID_ORIGIN` on sign-up/sign-out; specific sign-up error
  messages (exists / weak / blocked) and a visible sign-out failure.
- **Development CSP:** `'unsafe-eval'` is added to `script-src` only in development builds.
- **Verification:** unit and integration suites, lint, typecheck, build, `tokens:check`, `docs:check`,
  `secrets:scan`, `bundle:scan`, responsive checks, theme matrix, tour sweep, critical-flow E2E, and the
  port-3001 sign-up/sign-out regression all pass.

## Phase 10 — release readiness: email, CSP, backup rehearsal, security classification (2026-11-12)

- **Production email (R-03 resolved, D-75):** nodemailer SMTP transport configured only by env vars;
  the outbox stays development-only. `tests/integration/smtp-transport.test.ts` drives a real SMTP
  handshake with AUTH and asserts recipient/subject/body; bad credentials fail without leaking them (2/2).
- **CSP (D-76):** every route now sends a Content-Security-Policy (self-only sources, no frames or
  objects, `frame-ancestors 'none'`); `'unsafe-inline'` for scripts remains by design until nonce
  middleware lands (CSP-1, accepted). E2E passes with the policy enforced.
- **Backup/restore rehearsal executed:** pg_dump (172 KB) → fresh database → pg_restore (exit 0) →
  identical row counts, 52 indexes/18 CHECK constraints intact, `migrate status` up to date, score
  values preserved. Evidence table in DEPLOYMENT §10.
- **Regression evidence:** a non-test user's data (3 fields, 1 activity, 1 score) was identical before
  and after a full `npm run verify`; only `itest-` prefixed accounts are cleaned by test suites.
- **Security classification:** SECURITY.md §11 splits findings into Critical (none open), Release
  blockers (OpenRouter live verification; both email and CSP resolved today) and Accepted limitations.
- Docs: DEPLOYMENT §9–§11 (email, backup rehearsal, CSP), README env table, D-75/D-76.
- Dependencies added (justification): `nodemailer` (production SMTP; the standard Node mail client),
  `smtp-server` + `@types/nodemailer` (dev only: the real-SMTP test harness).

## Phase 10 — E2E suite, production fixes, deployment docs (2026-11-12)

- `scripts/e2e-critical-flows.mjs`: 14 critical flows against a real browser (anonymous redirect,
  registration, UI login, session persistence, field creation, nested navigation, manual logging,
  score display, theme persistence, reduced motion, usage page, mobile drawer, logout): **all pass against
  the production build (`next build` + `next start`)**.
- Bugs found by the E2E run and fixed: (1) the settings form could never save while the stored default
  colors were present — defaults are now exempt from the custom-color readability rule on client and
  server; (2) a P2002 race on the lazy `UserProfile`/`UserSettings` creation under concurrent first
  renders (prefetch + navigation) — replaced by `createMany({ skipDuplicates: true })` + read;
  (3) `data-reduced-motion` and `data-font` had been dropped in the Phase 10A layout rewrite — restored,
  with the font-family mapping for the user's font choice.
- Production build screenshot matrix (15 shots, `.local/audit/shots-prod/`) and labeled contact sheets
  for dev and production builds.
- `docs/DEPLOYMENT.md`: runtime requirements, environment variable names, secure production settings,
  first deployment, backup/restore rehearsal, logging guidance, deployment checklist and limitations.
- `docs/SECURITY.md` §10: focused Phase 10 review with executed evidence per control, the two bugs
  above, and the explicit non-certification statement.
- `scripts/theme-matrix-check.mjs` and `scripts/e2e-critical-flows.mjs` added to the verification toolbox.

## Phase 10A — Aurora design baseline implemented in production (2026-11-12)

- Design Baseline approved by the owner (previews v1–v3 preserved under `design/preview/`).
- `tokens.css` rewritten as six coordinated theme × mode systems (Aurora/Ember/Mist × Dark/Light) with
  multi-level tokens: primary scales (100–900), secondary/tertiary, chart series families, semantic and
  interactive states, gradient and glow tokens; glass surfaces carry alpha and are alpha-blended in the
  contrast checker. `tokens:check` now verifies 300 pairs across all six combinations.
- Theme identity is a separate user choice: `UserSettings.themeId` (Aurora default) added via
  migration `20261111222537_add_settings_theme_id` (additive, non-destructive); appearance mode stays
  `UserSettings.theme` (system/light/dark, resolved pre-paint for system). Layout emits
  `data-theme`/`data-mode`; stored defaults keep CSS tokens authoritative; user custom colors survive
  every theme switch.
- Production UI aligned with the baseline: ambient background (slow aurora drift + orbital motif +
  star specks + film grain), glass panels with the aurora edge, brand mark, RadarChart v3 (gradient
  stroke/fill, rim dots, axis ticks, scale chips, luminous points, draw-in), chat proposal cards with
  confidence meter and gradient score, self-hosted typography (Space Grotesk / Inter / Vazirmatn via
  next/font), GitHub footer on every page.
- Verification: `tokens:check` (300 pairs, 6 combos), `scripts/theme-matrix-check.mjs` (all six
  combinations in a real browser: attributes, distinct atmospheres, live numeric WCAG contrast —
  body text 14.1–17.5:1, primary buttons 5.1–8.7:1), production screenshots at 375/768/1440 in
  `.local/audit/`. `npm run verify` green.

## Phase 10 — second provider adapter, release readiness (2026-11-11, in progress)

- OpenAI adapter implemented (`lib/ai/adapters/openai.ts`, D-72): `GET /models` validates a key and
  lists models (`context_window` honored when present, pricing/free status honestly unknown),
  `POST /chat/completions` with `max_completion_tokens` and `response_format` when requested, closed
  typed error mapping (401/404/429+Retry-After/4xx/5xx), timeouts and network failures retryable.
  Registry now serves both providers; the settings provider select and model registry work unchanged.
- Tests: 10 new unit tests (10/10 pass); opt-in live test `tests/integration/openai-live.test.ts`
  mirrors the OpenRouter one (skipped without `OPENAI_API_KEY`); the full suite and `npm run verify`
  stay green.
- REQ-PRV-01 acceptance: "OpenRouter plus one official adapter pass contract tests" — met at the
  contract level; a real OpenAI request still needs an owner-configured key (opt-in live test).
- Visual audit for Phase 10A captured in `.local/audit/` (login, workspace, detail, settings, usage,
  mobile, drawer) via `scripts/visual-audit.mjs`.

## Phase 9 — usage and cost dashboard (2026-11-11)

- `GET /api/v1/usage/records` and `GET /api/v1/usage/summary` with provider, model and UTC range
  filters (max 366 days), pagination and per-user isolation (`usageQuerySchema`, `usageRecordSchema`,
  `usageSummarySchema`; the Phase 0 drafts in account.ts were replaced by `src/contracts/usage.ts`).
- Cost semantics (D-71): provider-reported costs stay `actual`; every other row is estimated at READ
  time from the versioned `ModelPricingRecord` effective at the record's instant, labeled
  `estimated` with its price source; rows without any pricing source show `none` ("No pricing data")
  instead of a fabricated number. Estimates are never persisted and never presented as an invoice.
- Dashboard page `/usage`: summary cards (requests, tokens, actual vs estimated), per-provider
  table, request history with status/error class, duration and labeled costs, GET-form filters that
  keep the state in the URL (D-38), pagination; nav link added.
- Integration tests `usage-api.test.ts`: isolation, filters, actual/estimated/unknown labeling with
  an exact estimate assertion, invalid range rejection. Browser-verified empty state.

## Phase 8 — animations, customization and responsive layout (2026-11-11)

- Radar chart: the shape morphs between the previous and the next real score values through a pure
  requestAnimationFrame interpolation (`lib/chart/animation.ts`, unit tested); morphs only between
  identical axes, jumps for no-data transitions, retargets from the displayed frame when interrupted.
  Subchart navigation plays a transform/opacity crossfade. No animation dependency added (D-69).
- Customization (Phase 8 columns already existed on `UserSettings`; no migration): the settings page
  gained the Appearance form — theme (system/light/dark), primary and secondary colors (verified
  palette + custom hex), font family (licensed local system stacks) and reduced motion (system/on/off).
  The layout applies the settings server-side (`data-theme`, `data-font`, `data-reduced-motion` and
  inline `--primary`/`--on-primary`/`--accent` triplets with a derived text color). Stored defaults
  keep the CSS tokens authoritative.
- Color validation: custom primary, secondary and field colors must reach 3:1 on BOTH theme surfaces
  (`lib/theme/appearance.ts`, unit tested; enforced in the settings and field services, `COLOR_UNREADABLE`).
- Sidebar: collapsible on desktop (animated `grid-template-rows`, `aria-expanded`); below 768 px the
  sidebar and the chat moved into a Drawer (dialog semantics, Escape/backdrop close, focus handling)
  with a bottom switcher.
- Reduced motion: one rule set in tokens.css covers the OS preference and the settings overrides;
  the pre-existing unconditional rule in globals.css was consolidated into it (fix: "Allow animations"
  now really allows them under an OS-level reduce preference).
- Verification: `scripts/responsive-check.mjs` (Playwright, local Chrome channel — D-70) passes
  13/13 checks at 375/768/1440 px including drawer open/close and both reduced-motion paths;
  screenshots in `.local/responsive/`. Unit tests: 12 new (appearance + animation). Integration:
  `customization-api.test.ts` (color validation, settings round trip). Dev dependency: playwright.
- Dependencies added: playwright (dev only; first use per decision D-21).

## R-05 fix — hashed reset tokens (2026-11-11)

- Password-reset tokens are no longer stored in plaintext: `verification.storeIdentifier` with
  `{ default: "plain", overrides: { "reset-password:": "hashed" } }` (decision D-68) hashes the full
  identifier with SHA-256 (base64url) through the library's supported storage layer. Lookups, deletion
  and the atomic single-use consumer apply the same transform, so the reset flow is unchanged.
- No database migration: the `identifier` column keeps its type; pre-existing plaintext rows stay valid
  only until their 30-minute TTL through the library's plain fallback.
- New regression tests (`tests/integration/reset-token-hash.test.ts`): no row contains the raw token,
  the documented digest is stored, reset with the raw token works and consumes the row, replay and
  unknown tokens are rejected, concurrent same-token resets have exactly one success.
- `auth-spike.test.ts` now asserts `resetTokenStoredInPlaintext === false` and verifies the TTL on the
  hashed row; `.local/spike-auth-report.json` reflects the fixed state.

## Recovery gate — pre-Phase 8 verification (2026-11-11)

- bundle:scan failure resolved at the dependency boundary: better-auth's own client code imports
  `@better-auth/core/env`, whose universal shim carried the `BETTER_AUTH_SECRET` identifier into client
  chunks. Upstream ships no browser condition, so a client-only stub (`src/lib/auth/better-auth-env-client.ts`)
  is aliased in via `turbopack.resolveAlias` (D-67). Scanner policy unchanged; `bundle:scan` now also fails
  on configured env values found in client assets (regression guard, mutation-checked).
- `tests/integration/ai-fixtures.ts`: the `as unknown as` cast was replaced with a parse against
  `sendMessageResponseSchema`; a contract drift now fails the fixture with a precise Zod error.
- Verification environment: disposable database `spider_chart_itest` in the development Docker PostgreSQL,
  migrations applied with `prisma migrate deploy` (no `db:reset`), `.env.local` with generated
  development-only secrets (git-ignored). Baseline and constraint migrations executed against real
  PostgreSQL for the first time (D-52 caveat closed): `prisma migrate status` reports up to date.
- Full suite executed: 309 passed / 3 skipped (opt-in live OpenRouter tests without a key) in ~258 s;
  docs/tokens/secrets gates, lint, typecheck, build (Next 16.4.6, Turbopack) and bundle:scan all pass.
- Auth spike report written: Argon2id accepted, sign-out revokes and hard-deletes the session row,
  reset tokens confirmed plaintext (R-05; Phase 10 decision stands).
- Docs synced: README status sections, SECURITY.md T10/R-05, TECHNICAL_DECISIONS.md D-67, this changelog,
  `.10x/status.md` and `.10x/handoff.md`.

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

## Fix — Windows paths and OQ-01 (2026-10-17)

- `check-docs`, `check-contrast`, `scan-secrets` now use `fileURLToPath` and posix-normalised paths (the owner's Windows run crashed with `C:\C:\...`).
- Scoring: owner decision OQ-01, daily drop cap of 1.5 points adopted in rules, oracle and fixtures (F1, F10 changed; F11, F12 added).

## Phase 2 — Database and authentication (2026-10-17) [implemented-unverified]

- Prisma 7 schema for every entity in DATABASE.md, raw constraints SQL, helper script, seed, `prisma.config.ts`.
- Better Auth with Argon2id (`@node-rs/argon2`), database sessions, 30-minute single-use reset tokens, rate limits, email outbox transport.
- `authed()` handler wrapper (trace id, origin check, authentication, error mapping), profile and settings API, lazy profile rows.
- Pages: login, register, forgot/reset password, profile (form), protected home and settings; session-aware header with log out.
- Tests: origin, error mapping, password hashing (unit); DB constraints, auth spike, profile API and isolation (integration).
- Dependencies added (justification): `better-auth` (D-05); `@node-rs/argon2` (Argon2id, prebuilt binaries incl. Windows); `@prisma/client`, `@prisma/adapter-pg`, `prisma` (D-03); `dotenv` (load `.env.local` for Prisma and tests); `tsx` (seed runner). Removed direct `pg` and `@types/pg` (the Prisma adapter brings `pg`).

## Phase 2 follow-up (2026-10-17)

- Owner run: lint, typecheck and 44 of 45 tests passed. The one failure (`expected 1 to be +0` after sign-out) was a test defect, not a session leak: sign-up auto-signs-in, so the user had two sessions and sign-out correctly removed one. The test now identifies the exact session token, asserts the row is physically deleted and the other session remains.
- ESLint: `banImports` now sends exact names to `paths` and globs to `patterns` (the owner's `paths`-only fix would have silently disabled the glob rules). `tests/unit/architecture-lint.test.ts` proves the rules fire.
- Removed an unused variable in `contracts.test.ts`; renamed `vitest.config.ts` to `.mts` to silence the CommonJS/ESM warning.

## Phase 3 — Fields and main chart (2026-10-17) [implemented-unverified except pure logic]

- Scoring core in `src/lib/scoring` (entry, trend with 1.5 cap, rollup, tree), 32 tests against the oracle fixtures, property test, mutation-checked.
- Field hierarchy: API (create, list, get, update, archive, permanent delete with confirmation, reorder), depth and count limits, case-insensitive sibling names, settings revisions, cross-user isolation.
- Snapshot rebuild and radar read model (top level and per-parent, as-of date, stale and expired handling, contributions).
- UI: Workspace with radar chart (custom SVG), field sidebar, field form with weekly schedule, honest loading/error/empty/no-data states.
- Palette tied to design tokens and checked by `tokens:check`.
- Dependencies added: none.

## Phase 3 lint fixes (2026-10-17)

- Owner's `verify` stopped at lint with 5 errors and 1 warning. Fixed: JSX literal `":"` (now an i18n key), `no-explicit-any` in three test files (typed fixtures helper and typed envelope), unused `TOLERANCE`.
- `react-hooks/set-state-in-effect` in `Workspace`: removed the effect entirely. Data is now loaded by the server component and the URL holds the view state (D-38).

## Phase 4 — Detail panel and subcharts (2026-10-17) [implemented-unverified except pure logic]

- Manual logging (`POST /activities`) with Idempotency-Key, expectation derived from schedules and session plans, excuse rules, supersede on re-report, snapshots rebuilt in the same transaction.
- Read models: entries (paginated), trend (day/week/month, 366-day limit, settings-change markers), field detail with includes, radar parent breakdown with contributions.
- Notes CRUD with isolation.
- UI: server-driven workspace, breadcrumb and subchart navigation, detail panel, custom SVG trend chart, manual log form, notes, loading and error routes.
- Tests: 16 pure tests (run here), integration tests for activities, history and notes, idempotency unit test.
- Dependencies added: none.

## Typecheck fixes (2026-10-19)

- Owner's `tsc` reported 7 errors: `stored` circular inference in `trend.ts` (annotated), wrong Prisma model name `Note` (is `FieldNote`), route-handler context type in the test helper (`never` context plus one cast), header typing in `idempotency.test.ts`. Two of these had hidden other `any`-typed code (`FieldNote` rows), which was re-reviewed.

## Phase 5 — Provider layer and API-key management (2026-10-19) [implemented-unverified except pure logic]

- OpenRouter adapter verified against the official API reference; typed error mapping that never forwards provider text.
- AES-256-GCM key encryption with row-bound AAD, key versions and rotation, fail-closed boot check, key masks only in responses.
- Connections API (create, list, rename, replace key, test, delete), model registry with TTL cache and verification-preserving refresh, default model with switch notice and context breadth.
- Settings page: add key, test, rename, replace, delete, model picker, context breadth, switch notice.
- In-memory rate limiter with `Retry-After`; `bundle:scan` gate; opt-in live test.
- Schema change: `ProviderConnection.contextBreadth` (needs a new migration, see DATABASE.md section 8).
- Dependencies added: none.

## Migrations fix (2026-10-20)

- Owner's `verify`: lint and typecheck green, 214 tests passed, 6 failed in `db-constraints.test.ts`. Cause: the database had no CHECK constraints or partial unique indexes. After `migrate reset`, Prisma had only the schema-derived migration, because `prisma/migrations` was never part of the delivered project and had been lost when the folder was replaced.
- Fix: `prisma/migrations` is now in the repository (`*_baseline`, `*_db_constraints`, `migration_lock.toml`). Removed `prisma/sql/`, `scripts/append-constraints.mjs`, and the `db:constraints` / `db:migrate:init` scripts. Added `db:reset`, `db:deploy`, `db:status`.
- New guards: `tests/unit/migrations.test.ts` (drift between schema and migrations, mutation-checked with three injected faults) and a database test that lists any missing rule with the command to fix it.
- Removed the unused `eslint-disable` directive in `openrouter.ts`.

## Phase 6 — AI chat and memory (2026-10-20) [implemented-unverified except pure logic]

- Shared `planAssessment` extracted from manual logging (behavior unchanged, covered by existing integration tests).
- AI pipeline: system prompt, bounded context by breadth, orchestrator (one call, at most one repair, every call reported), proposal builder (ownership, dates, derived expectation, backend preview scores), idempotent `sendMessage` with retry, usage records per call.
- API: chat messages, conversations (list, create, delete, messages), memory (list, create, update, delete). Contract additions: `localDate` on proposals, message list with turn, memory update and list schemas.
- UI: chat panel in the workspace (proposals clearly marked unconfirmed, questions, notes, provider and error states), memory page, nav link.
- Tests: 25 pure tests run here (mutation-checked); orchestrator, chat and memory tests written for your machine.
- Dependencies added: none. No schema change.

## Phase 6 typecheck fixes (2026-10-23)

- Owner's `tsc` reported 4 errors: `outcome` was no longer narrowed to an entry after it was re-planned in `proposals.ts` (the invalid case is now closed explicitly), and the test helper's error type lacked `detail`.
- `scan-secrets` now treats git-ignored local env files (such as `.env.local`) as fine and does not scan them; it fails if they are not ignored. Verified in three cases.
- Environment note: the build sandbox was reset between sessions and everything not delivered in the last zip was lost. Phase 7 and these fixes were rebuilt from that zip and committed immediately.

## Phase 7 — Scoring engine and activity logging (2026-10-23) [implemented-unverified except pure logic]

- Confirmation of AI proposals in one locked transaction, re-planned with current settings, with skip reporting and idempotent replay.
- Score review: correct (supersede), reject, flag, trace; trends rebuilt in the same transaction.
- `entry-writer` shared by manual logging, confirmation and correction (manual logging behavior unchanged); `stored-turn` module; contract changes (`decision`, `excuseCategory` on proposals, confirmation request and response, `scoreTraceSchema`).
- UI: accept and reject per proposal and for all, skip notes; flag, correct and reject on each recorded score.
- Tests: `confirm-api` and `scores-api` written for your machine (including fault injection and concurrency); 137 pure tests re-run here.
- Dependencies added: none. No schema change.

## Phase 10 — provider-change data preservation test (owner-approved, 2026-11-12)

- Added `tests/integration/provider-switch-preserves-data.test.ts`: seeds a field, a scored activity (ActivityEvent + ScoreEntry), a conversation and a memory item, replaces the API key, adds a second connection and switches the default provider; asserts every row survives unchanged (same ids, same computed score, exactly one default = the new connection). 1/1 pass; included in `npm run verify`.
- Added `scripts/openrouter-roundtrip.mjs` (prepared, not executed): reads `OPENROUTER_API_KEY`/`OPENROUTER_TEST_MODEL` from the environment only, refuses to run without a model PROVEN free by provider pricing, makes exactly the minimal provider calls, drives the real Persian chat → proposal → confirmation → chart → replay pipeline, never prints the key, and deletes the connection afterwards. Guard verified: exits with code 2 and setup instructions when no key is configured.
- Security docs updated: the verification gap is closed (SECURITY §11.3).

## Phase 10 — live OpenRouter attempt with the owner-configured free model (2026-11-12, FAILED — recorded honestly)

- Preflight passed: key present (value never printed), model ID matched `dots-studio/dots-3-note-preview:free`,
  provider data showed prompt=0 / completion=0 and no per-request fee, `response_format` +
  `structured_outputs` advertised, no model-level EU restriction fields.
- Live tests (`openrouter-live.test.ts`): key validation PASS; model list PASS; tiny chat FAIL — the adapter
  rejected the reply because `message.content` was not a string (a reasoning-style response under a 16-token
  budget; surfaces as provider_error).
- Full roundtrip script: 8/9 steps PASS (server, sign-up, connection, live key check, zero-pricing proof,
  catalog free flag, default model, field), then FAIL at "Persian message analyzed" with HTTP 502
  provider_error. Server-side evidence: exactly one usage row — operation=conversation, success=false,
  errorClass=provider_error, durationMs=30009 (the 30 s request timeout). The single repair never ran
  because the first call failed at transport level.
- Cleanup: the connection holding the real key was deleted (204) after the attempt; the synthetic
  `itest-roundtrip-*` user, its field and its failed message remain for inspection and are removed by
  later `cleanupTestUsers()` runs.
- Blockers: (1) the chosen model does not finish a structured reply within the 30 s timeout at this prompt
  size; (2) it returned no string content under a 16-token cap. Options for the owner: approve raising
  `AI_REQUEST_TIMEOUT_MS` (environment only) for a bounded re-run, or choose another free model with clean
  JSON behaviour. No production behaviour, schema, UI or design was changed; no paid fallback and no
  automatic retry occurred.

## Phase 10 — P1 response-parsing fix in both adapters, code-only (2026-11-12)

- One shared parser (`src/lib/ai/adapters/message-content.ts`, D-77) now extracts the assistant text for both
  OpenAI-compatible adapters: string content behaves exactly as before (including the empty string, which the
  orchestrator's validation + single-repair flow keeps handling); the documented text-part array
  `[{type:"text",text:"..."}]` is concatenated; null/missing content throws `empty_content` — or
  `truncated_content` when `finish_reason` is `length`; any other non-string shape throws `unsupported_content`.
  Reasoning fields (`reasoning`, `reasoning_content`) are never returned as the answer and never stored.
- The three codes extend the closed adapter error set (mirrored by `providerErrorCodeSchema`; the equality
  unit test keeps the lists in sync). They only refine the failure classification of the previous generic
  `provider_error`: no timeout change, no retry, no fallback, no orchestrator/contract/scoring/UI change, no
  database change.
- New unit file `tests/unit/adapter-message-content.test.ts` runs the same 11-case table against both adapters
  (normal and empty string, null, missing, text-part array, unsupported number and non-text array,
  finish_reason length with and without content, normal completion, reasoning fields beside null content) and
  asserts that neither provider text nor reasoning text ever reaches a result or an error message. The
  OpenRouter adapter's former generic assertions were updated to the precise codes.
- Executed: targeted unit files green (59/59 across the two adapter suites, the new shared-parser suite and
  the provider-contract suite); the rest of the chain green piecewise — docs:check, tokens:check, secrets:scan,
  lint, typecheck, the whole test suite with the known-blocked live file excluded via CLI filter (364 passed,
  3 skipped = the opt-in OpenAI live tests), build, bundle:scan. The raw `npm run verify` chain currently
  stops at the pre-existing opt-in OpenRouter live tiny-chat test (the known release blocker): it auto-runs
  while `OPENROUTER_API_KEY` is configured because tests/setup.ts loads .env.local into the vitest process.
- Honesty note: three verify attempts executed the opt-in live tests before this interaction was understood —
  each made the key check, the public model list call and the 16-token tiny chat on the free model ($0.00, no
  paid request). The parser change itself made no requests; the fix's verification steps were afterwards
  executed without network access. P2 (live test configuration) was left untouched per scope.

## Phase 10 — finish_reason=length hardening + permanent live-test isolation (D-78, 2026-11-12)

- Task A: `message-content.ts` now checks `finish_reason` BEFORE accepting any content: a token-limit
  termination ALWAYS throws `truncated_content` — non-empty string, empty string, text-part array, null or
  missing alike — so it can never enter the successful AI response path. Empty content with any other
  finish_reason keeps the existing repair behaviour; null/missing keeps `empty_content`; other shapes keep
  `unsupported_content`. Unit cases 7b/7c/7d cover string/empty/array + length for both adapters.
- Task B: both live test files (`openrouter-live.test.ts`, `openai-live.test.ts`) are double-gated — they run
  only when a real key is configured AND `OPENROUTER_LIVE_TESTS=1` is set explicitly. Plain `npm run test` /
  `npm run verify` never touch the network, even when `.env.local` holds a real key (tests/setup.ts loads it).
  All live assertions and request configurations are unchanged; `.env.local` was not touched.
- Opt-in procedure documented in the test headers, README, TEST_STRATEGY and API_PROVIDERS (D-78).
- Executed: full suite green with the gate active (live files skipped by default); the complete `npm run
  verify` chain green; zero network requests and zero provider tokens during this task.

## Phase 10 — integration test database isolation (D-79, 2026-11-13)

- The release audit proved that integration tests overwrote the shared `ModelCatalog` of the development
  database (`spider_chart_itest`) with fixture rows (`vendor/paid-b`) and never restored it. Tests now run
  against a dedicated database, `spider_chart_itest_runner`, derived from `DATABASE_URL` by swapping ONLY
  the database name on the same local server — no new secrets, `.env.local` unchanged.
- Guard: `tests/setup.ts` aborts the entire suite before any test module loads or write occurs when the
  resolved target is missing, malformed, non-postgres, on a non-local host, or not the dedicated database
  name. URLs are never printed (errors name databases and hosts only). The resolver is unit-tested
  (`tests/unit/db-isolation.test.ts`, 5 cases incl. a non-local refusal and all three known database names).
- Provisioning: new `npm run test:db:prepare` (`scripts/prepare-test-db.ts`) creates the dedicated database
  when missing and applies the committed migrations additively — never touches any other database.
- Cleanup: `cleanupIntegrationData()` (all 9 integration files) removes only test-owned users (`itest-`
  prefix, unchanged) and test-owned catalog fixtures (`modelId` starting `vendor/`). Catalog writes stay
  serial via the existing `fileParallelism: false`.
- Executed: dedicated database provisioned (3 migrations applied additively); full suite 373 passed /
  6 skipped (gated live tests) / 0 failed against the dedicated database; `spider_chart_itest` catalog
  byte-identical before and after the run; dedicated catalog clean (0 fixture rows) afterwards; a
  non-local `DATABASE_URL` override is refused by the guard before any write; `npm run verify` fully green
  and network-free. Zero provider API calls, no emails, no destructive operations.

## Phase 10 — roundtrip tooling: reliable cleanup + live-test database isolation (D-80, 2026-11-13)

- F1: `scripts/openrouter-roundtrip.mjs` now deletes the stored connection (encrypted key material) with
  best-effort cleanup on EVERY exit path — success, provider failure, validation failure, timeout, uncaught
  error, SIGINT/SIGTERM — and reports cleanup success/failure without credentials. Failures abort via a
  typed error; the summary and exit codes (0/1/2) are unchanged. SIGKILL/power loss remains uncoverable
  (stated honestly).
- F2: the roundtrip's catalog check now requests `&freeOnly=true` (our own API filter,
  `listModelsQuerySchema`), so the chosen model cannot be lost to pagination of the full catalog.
- D-80 isolation: the server for the roundtrip starts with `npm run dev:test` (DATABASE_URL overridden in
  the process env → `spider_chart_itest_runner`; Next never overrides an existing env var) and the script
  fail-closed-verifies, via a read-only marker check right after sign-up, that the server actually wrote
  the dedicated database — otherwise it refuses before ANY provider interaction. `--check-only` runs the
  whole pre-flight and exits before the first provider call.
- Recovery: `npm run test:db:cleanup` removes leftover `itest-*` users and `vendor/…` catalog fixtures from
  the dedicated database only (guarded). better-auth user deletion is not enabled, so HTTP-only user
  deletion does not exist — the guarded script is the supported mechanism.
- Executed locally (zero provider calls, zero network beyond localhost): unit suite incl. a new TS↔JS
  drift guard 6/6; demo A — server on the dedicated database passes `--check-only` (exit 0, no provider
  call); demo B — the default development server is REFUSED by the marker check (exit 1) and its single
  probe user was removed afterwards; development catalog unchanged (1 row before/after); dedicated
  database cleaned (probe user removed); `npm run verify` fully green.


## Phase 10 — Dynamic Hybrid Scoring Engine + UX closure (D-81, 2026-11-13)

- Stage 1 (approved Option A): `src/lib/scoring/rollup.ts` reimplemented as a Dynamic Hybrid Parent/Child
  rollup — the parent participates with 0.4 (dynamic default) or its explicit selfWeight only when it has a
  valid effectiveTrend; valid zeros are data; missing/expired data renormalizes to the other side; explicit
  selfWeight 0/1 disable a whole group (disabled-only â†’ null, never a silent override); importance is
  normalized among eligible children; confidence is allocation-weighted recursively; two staleness flags
  (`hasStaleContributor` OR / `allContributorsStale` AND) cover participating sources only. goalText/schedule
  no longer gate parent participation. `src/lib/services/radar.ts` passes per-node staleness/confidence and
  reconstructs historical importance/selfWeight from FieldSettingsRevision with the end-of-local-day policy
  (`src/lib/services/field-settings-history.ts`). Regression matrix R1-R27 in `tests/unit/rollup-hybrid.test.ts`;
  stale/as-of integration coverage updated in `tests/integration/radar.test.ts`.
- Stage 2: manual logging now warns when the description sounds like a different field and requires explicit
  confirmation (`ManualLogForm.tsx` + `log.mismatch.*` keys); the all-skipped validation error carries
  human-readable explanations instead of raw reason codes (activities.ts); a strengths/weaknesses summary
  (highest/lowest scored axes with confidence/stale qualifiers) renders above the radar
  (`StrengthsWeaknesses.tsx` + `chart.summary.*` keys). Parent visibility is resolved by the Stage 1 rollup
  (R16/R22).
- Stage 3: note suggestions are surfaced in the chat turn (`turnSummarySchema.notesSuggestions` +
  `ChatPanel` rendering; they remain suggestions, never stored as notes without the user); the invalid-analysis
  fallback reply is language-aware (`fallbackReplyFor`, en/fa); conversation history gained a list/switch/delete
  control (`ChatPanel` + `?conversation=` page param + `getChatState` preference).
- Stage 4: the provider-switch preservation test already covers Field, ActivityEvent, ScoreEntry, Conversation,
  MemoryItem, unchanged ids/scores, exactly-one-default — verified, no changes needed.
- Stage 5: all documented limitations re-checked and unchanged (L-08 memory window, R-06 in-memory rate
  limiting, CSP-1, R-03 external email, D-78 live gating). Manual owner actions remain: SMTP relay + DNS +
  mailbox verification, and the OpenRouter live roundtrip approval with a secured key.
- Executed: targeted suites green during the stages; `npm run verify` fully green at the end; no provider
  calls, no network beyond localhost, no destructive operations. Committed after owner review.


## Phase 11.3 — OpenRouter LIVE ROUNDTRIP: SUCCESS (2026-11-15)

- The previously blocked release requirement is RESOLVED: the full controlled live roundtrip passed
  19/19 steps against the real OpenRouter API with `baidu/ernie-5.5-flash-preview:free` (free tier,
  $0.00). Verified end-to-end: key validation, zero-cost proof from provider data, app-catalog free
  agreement, dedicated-database isolation gate, Persian message analyzed valid on the FIRST attempt,
  one structured proposal, ActivityEvent + ScoreEntry created, radar updated (8.89), message replay
  without re-analysis, no duplicate records, confirmation replay stored (idempotent-replayed header),
  and the stored connection deleted afterwards (no key material at rest).
- Provider-reported usage for the pipeline chat: 938 input + 1487 output tokens in 8.3 s.
- Model substitution per the approved fallback plan: `deepseek/deepseek-chat-v3-0324:free` returned
  404 (delisted from the current free tier of 17 models); `inclusionai/ling-3.2-flash:free` failed the
  pipeline twice (provider 5xx at the ~30 s gateway window); `ernie-5.5-flash-preview:free` succeeded.
  Gemma stayed excluded per the owner's standing restriction.
- Tooling fix: the roundtrip's confirmation-replay assertion now replays with the ORIGINAL successful
  key — the idempotency middleware intentionally does not cache error responses, so a fresh-key replay
  of a fully decided turn can never produce the header (script bug, not a product bug).
- Cleanup: 5 synthetic roundtrip users removed from the dedicated database via test:db:cleanup; the
  stored connection was deleted by the script; no key material remains at rest.

## Phase 12.4 â€” Provider Ecosystem Expansion & OpenRouter Authentication Fix (2026-11-16)

- Provider registry expanded from 2 to 12 built-in providers (D-83): OpenRouter (native), OpenAI,
  Gemini (OpenAI-compatible endpoint), DeepSeek, Mistral, xAI, Groq, Together AI, Fireworks AI,
  Cerebras, Perplexity (all genuinely OpenAI-compatible), and Anthropic (native Messages API adapter
  with x-api-key auth, anthropic-version header, system-parameter mapping and text-block joining).
  A generic OpenAI-compatible adapter (`openai-compatible.ts`) is parameterized by catalog base URL,
  token parameter (max_completion_tokens for OpenAI, max_tokens elsewhere) and per-provider response
  parsing via the shared D-77 assistant-message parser.
- Custom providers: users can add a provider with their own HTTPS base URL (Settings), edit its
  configuration, replace its API key, test the connection, enter the model id manually, set it as the
  default and remove it safely. SSRF hardening (`security/url-guard.ts` + `hardened-fetch.ts`):
  HTTPS-only, no IP literals, no localhost/private-suffix hostnames, no embedded credentials.
- Hardened transport for every OpenAI-compatible provider: per-hop DNS resolution where EVERY
  resolved address must be global unicast (allow-only classifier covering private, loopback,
  link-local, CGNAT, metadata 169.254.169.254, multicast, reserved, documentation, benchmarking,
  IPv4-mapped IPv6, NAT64, Teredo, 6to4), socket pinned to the validated address with SNI/Host
  keeping the hostname (resolve/connect gap closed), manual redirects (max 3, per-hop revalidation,
  protocol downgrade rejected, Authorization header never forwarded to a redirect hop), 8 MB response
  byte cap enforced while streaming, and fixed-message errors only.
- OpenRouter authentication fix (D-82 residual): 403 is no longer classified as invalid_key â€” it maps
  to `permission_denied` and 402 to `insufficient_credits`, so a permission/privacy restriction or a
  credit requirement can never surface as "The provider rejected your API key". The connection status
  for these is "error" (the chat proceeds and surfaces the specific provider failure), not "invalid".
- Database: one additive migration (`20261116090000_provider_ecosystem`) extends ProviderId (9 new
  values incl. custom), ProviderErrorCode (2 new values) and adds a nullable baseUrl column. No data
  is changed; the previous application version remains compatible.
- Additive contracts: turnSummarySchema.notesSuggestions surfaced in chat (Phase 12.3), radar axis
  hasStaleContributor/allContributorsStale (D-81) and the extended provider ids.
- Tests: hardened-transport scenarios (DNS validation, pinning, redirect downgrade/metadata/loopback,
  cross-origin Authorization isolation, byte cap, timeout), custom-provider URL guard, Anthropic
  adapter, OpenAI-compatible factory and the updated 402/403 mappings â€” the full suite passed with
  zero failures. OpenRouter model search, free-only filtering and selection are unchanged
  (`ModelPicker` untouched). No live provider calls were made; the owner retests with their key.

