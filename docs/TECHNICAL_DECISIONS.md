# Technical Decisions, Contradictions and Ambiguities

## 1. Contradictions and ambiguities found in the Master Prompt (Phase 0, task 8)

| ID | Finding | Source | Resolution |
|----|---------|--------|------------|
| C-01 | Phase 4 tests parent/child score calculation and Phase 3 needs real trend data, yet the scoring module is Phase 7 | §19 Phases 3, 4, 7 | Pure scoring core is built in Phases 3–4; Phase 7 adds pipeline and confirmation (see PHASES.md) |
| C-02 | Real score history is required before the AI chat exists, while mock data is forbidden | §0.8, §19 Phases 3, 4, 6 | Manual activity logging (`POST /api/v1/activities`) delivered in Phase 4; also the no-key fallback |
| C-03 | Phase 6 produces proposed scores, but confirming them is Phase 7 | §19 Phases 6, 7 | Phase 6 stores proposals as `proposed`; Phase 7 enables confirm/correct |
| C-04 | "Single request for conversation and extraction" versus "invalid output gets a repair attempt" versus "no hidden requests" | §5.1, §5.2 | Normal path is one request. A single repair request is allowed, always logged in `APIUsageRecord` with `operation = repair` and visible in the dashboard |
| C-05 | Persian conversation for the owner versus English internal prompts, schemas and UI | §2, §24.2, §24.3 | Prompts, enums, field names, UI default are English. The system prompt injects `preferredLanguage` from the profile and requires `reply` and `reasoning` in that language. Evidence quotes stay verbatim in the user's language |
| C-06 | "Reputable session-based solution" while §14 also demands Argon2id and secure recovery | §3, §14 | Library with database sessions plus custom Argon2id hasher (D-05), verified by a Phase 2 spike |
| C-07 | Password recovery requires email delivery but no email provider is specified | §14 | `EmailTransport` interface, local outbox in development, production transport decided before release (risk R-03) |
| C-08 | Master key "from a secure environment variable" without a rotation story | §4.5 | Ciphertext carries `keyVersion`; rotation procedure in SECURITY.md |
| C-09 | Persian/RTL is mentioned in Phase 8 testing but the default UI is English | §2, §19 Phase 8, §24.2 | Localization resources and logical CSS properties from Phase 1; Persian UI deferred (REQ-UI-05) |
| C-10 | "Proposed scores with evidence, reasoning and confidence" (§5.2) versus "model must not produce arbitrary numbers" (§6.5) | §5.2, §6 | `proposed_scores` carries **assessments**, not numbers; the numeric preview is computed by the backend (D-07) |
| C-11 | §16 entity list lacks a place to hold validated AI output awaiting confirmation, and lacks idempotency storage | §16, §10 | Added `AiTurn` and `IdempotencyRecord` (documented in DATABASE.md) |
| C-12 | "Free or paid status only when supported by a reliable source" versus showing free models prominently | §4.3, §17 | `isFree` is nullable; UI shows "free" only when the provider data proves it, otherwise "unknown" |

## 2. Decisions

| ID | Decision | Alternatives | Rationale | Status | Revisit when |
|----|----------|--------------|-----------|--------|--------------|
| D-01 | Modular monolith in one Next.js app | Separate API + worker; SPA + BaaS | §3 asks to avoid extra services; team of one | Accepted | AI calls exceed route time limits |
| D-02 | Next.js 16 (App Router), React 19, Node 22 LTS, strict TypeScript. Dependency ranges use caret on the major; exact versions are fixed by the lockfile after the first `npm install` | Next.js 15 | Version 16 is the current active LTS line; version 15 leaves maintenance LTS on 21 Oct 2026 (found by web search, 2026-10-17). Latest patch numbers differ between sources, so none is pinned in docs | Accepted | Next major release |
| D-03 | Prisma 7 with `prisma.config.ts`, generator `prisma-client`, `@prisma/adapter-pg` driver adapter, ESM | Prisma 6; Drizzle | Prisma 7 requires config file and driver adapter (found by web search, 2026-10-17); matches §3 (Prisma named explicitly) | Accepted | Phase 1 install proves compatibility with Next 16 |
| D-04 | Zod 4 is the single contract source; types by `z.infer`; use Zod 4 forms (`z.uuid()`, `z.iso.date()`, two-argument `z.record`) | Hand-written types; Zod 3 | Zod 4 is the package default; avoids drift (api-contract-forge rule) | Accepted | — |
| D-05 | Better Auth with database sessions and a custom Argon2id hasher | Auth.js, custom layer | Auth.js now sits under Better Auth; Better Auth uses database sessions by default and is TypeScript first (web search, 2026-10-17). Argon2id override is **unverified**: Phase 2 spike decides; fallback is a small in-house layer | Accepted by owner 2026-10-17; custom Argon2id hasher is the documented library pattern; run-time proof pending (`tests/integration/auth-spike.test.ts`) | Spike report from the owner's machine |
| D-06 | Scoring core is a pure module with no I/O and lint-enforced import bans | Scoring inside services | Testable, reproducible, cannot be bypassed by model output (REQ-SCR-01) | Accepted | — |
| D-07 | The model returns assessments (`completion`, `partialRatio`, evidence, reasoning, confidence), never a stored number; expectation is derived by the backend | Model proposes numeric scores | Satisfies §6 principle and §6.5 | Accepted | `scoring-v2` with measured values |
| D-08 | Trend is a half-life weighted mean (7 days, 60-day window); rollups are computed on read; no propagated rows for parents | EWMA by observation, stored propagation | Handles gaps (no data ≠ zero), rebuildable on correction, prevents double counting. Owner added a 1.5-point daily drop cap (OQ-01, 2026-10-17), so snapshots are sequential | Accepted | — |
| D-09 | Idempotency by unique constraints (`clientMessageId`, `fingerprint`) and `Idempotency-Key` records | Client-side debounce only | Retries must be safe at the database level (§10, §20) | Accepted | — |
| D-10 | Provider keys: AES-256-GCM, per-row AAD (`userId|connectionId`), `keyVersion`, master key in env | KMS, browser-held keys | §4.5 requires env master key; browser-held keys violate server-only rule | Accepted | KMS available in deployment |
| D-11 | Radar chart and trend chart: custom SVG (pure geometry in `lib/chart/geometry.ts` and `trend-geometry.ts`, unit tested); no Recharts dependency (see D-39); Framer Motion arrives in Phase 8 for the shape morph | Recharts everywhere | Gaps for missing data, per-axis keyboard access, hollow no-data markers and reduced motion are simpler to control in SVG. **No benchmark against Recharts was run**; the decision rests on those control requirements only | Accepted without spike | Phase 8 if animation proves hard |
| D-12 | Confirmation required for every AI proposal in MVP (`confirmPolicy = ask_always`) | Auto-confirm at high confidence | Safer default; setting column keeps the option open | Accepted | After Phase 7 usage |
| D-13 | Store `localDate` (user timezone) plus `occurredAt` (UTC) | UTC only | "Today" must match the user's day; snapshots keyed by local day | Accepted | — |
| D-14 | Fields with history are archived, not deleted; hard delete needs explicit confirmation | Cascade delete | History must survive renames and removals (§9) | Accepted | — |
| D-15 | Email through `EmailTransport` interface; local file outbox in development | Hard-wire a vendor | C-07 | Accepted | Before Phase 10 |
| D-16 | Verification gate: a phase that cannot be executed in the current environment is `implemented-unverified`, never `passed` | Report as done | §0.8 and §22 forbid claiming completion without verification | Accepted | — |
| D-17 | `docs-check` script (Node, no dependencies) validates documentation consistency from Phase 0 on | Manual review | Keeps REQ-DOC-03 enforceable | Accepted | — |

## 3. Known limitations

| ID | Limitation | Effect | Plan |
|----|------------|--------|------|
| L-01 | Difficulty ceilings can be raised by the user for every field | Axes can look higher | OQ-02 in SCORING_RULES.md |
| L-02 | Free provider models may be rate-limited or withdrawn | Chat can fail | Typed errors, explicit fallback setting |
| L-03 | Build sandbox cannot reach the npm registry | Phase 1 onward cannot be executed there | Verification commands are documented; the owner runs them (see README). Pure modules are additionally run here with a minimal runner |
| L-04 | No permanent-delete or session-plan editor in the UI | Users must use the API for hard delete and plan definitions | Phase 4 |
| L-06 | Concurrent identical first requests with the same Idempotency-Key can both execute | Duplicate processing is harmless for manual logging (merge by fingerprint); not safe for future non-mergeable operations | Add a claim row before executing when such an operation appears |
| L-08 | No automatic long-term memory summarization; older messages simply fall out of the history window | The assistant forgets older conversation unless the user saves memory items | Later phase |
| L-09 | The chat panel shows the latest conversation only (no conversation list UI) | Older conversations are reachable through the API only | Later phase |
| L-10 | The invalid-output fallback reply is English whatever the profile language | A Persian user sees one English sentence in that rare case | Localize with the UI later |
| L-11 | `notesSuggestions` from the model are stored in the turn but not shown or saved | Suggested notes are not offered to the user yet | A later phase (not part of Phase 7) |
| L-07 | The rate limiter is in memory: per process, reset on restart, not shared between instances | Limits can be exceeded across instances or after a restart | Shared store before scaling out (R-07) |
| L-05 | No component-level tests for React components (no jsdom or Testing Library installed) | Chart states are verified through pure geometry tests and manual checks only | Add in Phase 8 |

## 4. Additional decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| D-18 | AI contract keys are the camelCase equivalents of the Master Prompt section 5.2 names (`detected_activities` becomes `detectedActivities`) | One naming convention across API, contracts and TypeScript |
| D-19 | Per-user field limit defaults to 100 so the whole tree fits in one page at the maximum page size (100) | Avoids a special non-paginated tree endpoint |
| D-20 | Defaults (difficulty 5, importance 1) are applied by the service, not by schema defaults | A PATCH must never reset a value that was omitted |
| D-21 | Phase 1 installs only dependencies that code already uses; Prisma, Playwright, shadcn helpers and Framer Motion arrive with their first use | REQ-GEN-03 (no needless dependencies) |
| D-22 | Phase 1 placeholder pages contain no forms or buttons that do nothing; they state the delivering phase | Master Prompt 0.8 (no dead buttons) |
| D-23 | `next lint` no longer exists in Next 16, so linting runs through the ESLint CLI (`eslint .`) | Script and flat config written accordingly; unverified until first install |
| D-24 | Scripts derive paths with `fileURLToPath(import.meta.url)` and normalise relative paths to `/` | `new URL(...).pathname` yields `/C:/...` on Windows and broke `check-docs` for the owner (bug fixed 2026-10-17) |
| D-25 | Application primary keys use database-generated UUIDv4 (`uuid()`), not application-generated UUIDv7 | Avoids relying on an unverified Prisma feature; index-locality gain is irrelevant at this scale |
| D-26 | Prisma default naming (no `@@map`/`@map`) | Zero mapping risk; cost is quoted identifiers in raw SQL |
| D-27 | Provider key ciphertext stored as `String` (`v1.<keyVersion>.<iv>.<ct>.<tag>`), model renamed `ProviderConnection` | Matches SECURITY.md format; avoids `aIProviderConnection` client accessor |
| D-28 | Email verification is not required to log in (MVP) | No production email transport yet (R-03); avoids a login flow that cannot complete |
| D-29 | No Next.js proxy/middleware; every protected page calls `requireUserOrRedirect()` and every `/api/v1` handler is wrapped in `authed()` | One real check per surface instead of an optimistic redirect that can drift from it |
| D-30 | Profile and settings rows are created lazily by `upsert` on first read, not by an auth hook | A failed hook would leave a user without rows; upsert is self-healing |
| D-31 | `auth` and the Prisma client are lazy singletons; env is validated on first use | `next build` must not require secrets |
| D-32 | ~~Raw-SQL constraints appended to the init migration by a script~~ **Superseded by D-51** | Failed in practice: the migrations folder was not part of the delivered project |
| D-33 | `authed()` passes route params through (`authed<{ id: string }>`), malformed ids return 404 before any query | Next 16 params are promises; a bad uuid must not reach the database |
| D-34 | Field deletion has two modes: `archive` (default, keeps history, cascades to subfields) and `delete` (needs `confirmHistoryLoss=true` when any score history exists; children are deleted first because the parent key does not cascade) | D-14 |
| D-35 | Moving a field is only possible through `POST /fields/reorder` (validates cycles, depth and name clashes for the whole batch); PATCH rejects `parentId` changes | One code path for tree changes |
| D-36 | Default field colors come from the ten design tokens; `check-contrast` fails if `palette.ts` drifts from `tokens.css` | Single source of truth |
| D-37 | The Phase 3 UI offers create, edit, archive and weekly schedule; permanent delete, session-plan editing and custom hex colors are API-only or deferred | Keeps the phase small; recorded as limitations L-04, L-05 |
| D-38 | Workspace state is server-driven: chart level (`parent`), selection (`field`) and trend granularity live in the URL; the server component loads all data; client components only hold transient UI state and call `router.refresh()` after a change. `loading.tsx` and `error.tsx` provide the loading and error states | React 19's `set-state-in-effect` rule rejects fetching into state from an effect; this is the idiomatic App Router fix and makes views linkable |
| D-39 | The trend chart is custom SVG instead of Recharts | A missing day must be an absent point and long gaps must be drawn dashed; doing that with a pure, tested geometry function is simpler than configuring a library and avoids a dependency (REQ-GEN-03) |
| D-40 | Manual entries are stored `confirmed`; skipped items are returned with a reason instead of being dropped silently; a request where everything is skipped is rejected | The user is the author of manual entries; silent drops would hide why a miss did not count |
| D-41 | Idempotency: `Idempotency-Key` plus request hash, 24 h, stored full envelope; two simultaneous first requests may both run, which is safe because activities merge by fingerprint | Avoids a lock table; documented as limitation L-06 |
| D-42 | `GET /fields/{id}` supports `?include=children,settingsHistory` through the whitelist helper | Detail panel needs settings history with before/after values |
| D-43 | `AdapterError` and the closed error-code list live in a dependency-free module (`lib/ai/errors.ts`); the contract module re-exports the class and a test keeps the code list equal to the Zod enum | Adapters and their tests run without zod; one source for the error type |
| D-44 | Master key is read from the environment into a keyring (current key, optional previous key for rotation); `instrumentation.ts` validates it at server start | Fail closed (REQ-KEY-03) without coupling every request to the key |
| D-45 | Provider key ciphertext is bound to its row through AAD `userId|connectionId`; the connection id is generated before insert | A ciphertext copied to another row or user cannot be decrypted (T1/T2) |
| D-46 | `contextBreadth` is stored on the connection row and written when it becomes default | Master Prompt section 12 asks for a per-switch choice; this needs no extra table |
| D-47 | The model catalog is replaced per provider in one transaction and keeps verification verdicts; a failed refresh serves the old catalog | Verification is expensive to re-earn; an old list beats no list |
| D-48 | Setting a default requires the model to exist in the catalog, a non-rejected key, and the switch acknowledgement when another connection is default | REQ-MOD-02 and Master Prompt section 12 |
| D-49 | Only OpenRouter has an adapter in this step; other providers appear in the contract enum but are rejected with `PROVIDER_NOT_SUPPORTED` | REQ-PRV-01 stays partially met until a second adapter exists |
| D-50 | `Response` envelope for the stored idempotent replay is stored whole | See D-41; the provider routes use the normal helpers |
| D-51 | Migrations (`prisma/migrations`) are committed and shipped with the code: a `baseline` derived from `schema.prisma` and a `db_constraints` migration with the raw rules. Verified by a no-database drift test and a database test | A reset or fresh clone must reproduce the full database, rules included. Owner's reset on 2026-10-20 produced a constraint-free schema because the folder had been lost |
| D-52 | The baseline SQL was generated by a one-off script from `schema.prisma` (Prisma's naming and ordering) because the build sandbox cannot run the Prisma CLI. It is validated structurally (sqlite, FK targets and types) but **not executed against PostgreSQL here**; the authoritative check is `npx prisma migrate dev` reporting that the database is in sync | Honest provenance; future migrations come from Prisma itself |
| D-53 | Proposals live in `AiTurn.result` until confirmation (Phase 7); no `ScoreEntry` or `ActivityEvent` rows are written for them | Refines C-03: unconfirmed data stays structurally separate and cannot collide with the live-entry unique index |
| D-54 | The assessment rules were extracted to `lib/scoring/plan.ts` and used by both manual logging and the AI path | REQ-SCR-01: one implementation of the rules |
| D-55 | Model memory suggestions are stored immediately as `pending` items and used only after the user confirms them in the memory page | REQ-MEM-02; avoids a second storage for candidates |
| D-56 | Context breadth mapping: narrowest = field list only; memory_summary adds profile goals and confirmed memory; broader adds recent confirmed entries and current trends. Field list is always sent because ids must be mapped | Master Prompt sections 10 and 12 |
| D-57 | Conversation history sent to the model is the last 12 messages within 6000 characters; there is no automatic long-term summarization yet | Simple and bounded; see L-08 |
| D-58 | Retrying a `clientMessageId` whose analysis did not complete re-analyses it; an analysed one is replayed | Makes provider failures recoverable without duplicates |
| D-59 | A usage record is written per provider call including failed ones and the repair call | REQ-AIC-03 (extra requests are visible) and REQ-USE-01 |
| D-60 | The invalid-output fallback reply is a fixed English sentence | Nothing trustworthy to translate; see L-10 |
| D-61 | A proposal that cannot be recorded at confirmation is stored as `rejected` and returned in `skipped` | A decided state must be final; the user is told why (REQ-ERR-01) |
| D-62 | Confirmation re-plans with current field settings instead of trusting the preview | The preview can be stale after a difficulty or schedule change |
| D-63 | AI activities merge by fingerprint `ai:<activityKey>` and day, so a re-report supersedes instead of duplicating | Same idea as manual logging; limitation: a model reusing one generic key for two distinct sessions in a day would merge them |
| D-64 | Flagged scores stop counting until corrected or rejected; there is no separate "unflag" | Keeps the status model small (R10, R11) |
| D-65 | The request contract no longer carries memory-candidate decisions | Memory suggestions are decided on the memory page (D-55) |
| D-66 | Fault injection uses `vi.mock` of the snapshot module with a one-shot flag rather than `vi.spyOn` on a module namespace | `spyOn` on ESM exports is not reliable across Vitest versions |
| D-67 | The vendor env shim `@better-auth/core/env` is replaced by a client-only stub through `turbopack.resolveAlias` (`browser` condition; `src/lib/auth/better-auth-env-client.ts`) so the `BETTER_AUTH_SECRET` identifier never reaches client chunks | Scanner allowlist for vendor files; disabling the scan; aliasing for server and client alike | The shim reaches the browser through better-auth's own client code (`client/config.mjs` → `utils/url.mjs`) and upstream ships no `browser` condition, so no import-path change on our side can avoid it. The stub is behavior-identical in the browser (every lookup is undefined; `getBaseURL` falls back to `window.location.origin`, which `lib/auth/client.ts` relies on) and a missing export fails the build loudly. Scanner policy stays strict; `bundle:scan` additionally fails on configured env values found in client assets. Accepted 2026-11-11 (recovery gate) | better-auth upgrade that ships a browser condition |
| D-68 | Password-reset tokens are stored hashed: `verification.storeIdentifier: { default: "plain", overrides: { "reset-password:": "hashed" } }` (the library's supported storage layer; SHA-256 base64url of the full identifier) | Custom reset endpoints; hashing through prisma-client interception; leaving tokens plaintext (R-05) | The library applies the same transform on create, find, delete and its atomic `consumeVerificationValue`, so lookups and race-safe single-use consumption keep working unchanged; the spike confirmed the option exists and is typed in 1.7.19. Email-verification identifiers stay plain. Pre-existing plaintext rows remain usable only until their 30-minute TTL through the library's plain fallback, so no data migration is needed and no outstanding token must be invalidated manually. Accepted 2026-11-11 | better-auth upgrade changing the option or the reset flow |
