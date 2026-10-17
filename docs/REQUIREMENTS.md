# Requirements Baseline

Source of truth: the Master Prompt (`Spider_Chart_Master_Prompt_English.txt`). Every requirement below
carries a stable ID, its source section (`Src §`), its scope, the phase that delivers it, and an
**acceptance criterion** that can be verified by a test, a command, or a documented manual check.

`scripts/check-docs.mjs` parses this file and fails if a row is malformed, has no acceptance criterion,
points to an unknown phase, or if a Master Prompt section is not covered by any requirement.

**Scope vocabulary:** `MVP` = must ship in the first release. `Deferred` = recorded, designed for, not built in MVP.
**Phase vocabulary:** `0`–`10` as defined in [PHASES.md](PHASES.md); `all` = applies to every phase.

## 1. Requirement table

| ID | Requirement | Src § | Scope | Phase | Acceptance criterion |
|----|-------------|-------|-------|-------|----------------------|
| REQ-GEN-01 | Develop in phases; never build everything in one step | 0 | MVP | all | Each phase ends with a stage report in the §23 template; the next phase starts only after the exit criteria pass |
| REQ-GEN-02 | Test, debug and regression-check after every phase and significant step | 0 | MVP | all | Stage report lists commands run, results, and the regression set re-run |
| REQ-GEN-03 | Smallest-change policy: no speculative rewrites, no duplicate components, no needless dependencies | 0 | MVP | all | Each new dependency has a one-line justification in the changelog; diffs are scoped to the step |
| REQ-GEN-04 | Never present mock data or dead buttons as a finished feature | 0 | MVP | all | Feature status table uses only: not implemented / in progress / complete / affected by bug / implemented-unverified |
| REQ-GEN-05 | Document every architectural decision, DB change, contract change and limitation | 0 | MVP | all | `TECHNICAL_DECISIONS.md` has an entry for each; `check-docs` passes |
| REQ-GEN-06 | No secrets, tokens or personal data in git, README, logs or public code | 0 | MVP | 1 | `.gitignore` covers `.env*` (except `.env.example`); secret-scan script finds no key-like strings |
| REQ-DOC-01 | README is the primary reference and contains every section listed in Master Prompt §1 | 1 | MVP | 0 | `check-docs` verifies all required README headings exist |
| REQ-DOC-02 | Supporting docs exist and are linked from the README | 1 | MVP | 0 | `check-docs` verifies each linked file exists |
| REQ-DOC-03 | Documentation is updated in the same task as every code change | 24.1 | MVP | all | Stage report has a "README and documentation status" section; `check-docs` finds no dangling file references |
| REQ-DOC-04 | All repository artifacts are English-only | 24.2 | MVP | all | `check-docs` scans text files for Arabic-script characters and reports any outside the allow-list |
| REQ-DOC-05 | Direct communication with the project owner is in Persian; code and docs stay English | 24.3 | MVP | all | Chat reports are Persian; `check-docs` English-only scan passes |
| REQ-ARCH-01 | Integrated Next.js (App Router, TypeScript) application; no extra services without proven value | 3 | MVP | 1 | App starts with one `npm run dev`; `docs/ARCHITECTURE.md` lists no additional deployable service |
| REQ-ARCH-02 | Stack: Tailwind, shadcn/ui, Framer Motion, chart library, PostgreSQL, Prisma, Zod, Vitest, Playwright | 3 | MVP | 1 | `npm run verify` (lint, typecheck, unit tests, build) passes on a clean checkout |
| REQ-PRV-01 | Provider-agnostic adapter layer (OpenRouter, OpenAI, Anthropic, Gemini, OpenAI-compatible, future adapters) | 4.1 | MVP | 5 | `AIProviderAdapter` interface exists; OpenRouter plus one official adapter pass contract tests; others documented as incremental |
| REQ-PRV-02 | OpenAI-compatible custom base URLs with SSRF controls | 4.5 | Deferred | 5 | Documented as deferred; no custom-URL field is exposed in MVP UI |
| REQ-KEY-01 | `AI Providers & API Keys` UI: add, label, test, status, default model, switch, delete, replace | 4.2 | MVP | 5 | Playwright flow covers add, test, set default, replace and delete a key against a stub provider |
| REQ-KEY-02 | A saved key is never displayed again; only label and masked tail | 4.2 | MVP | 5 | API response and DOM contain no key material; test asserts masked format `••••abcd` |
| REQ-KEY-03 | Keys are encrypted at rest; master key comes from an environment variable | 4.5 | MVP | 5 | Unit test round-trips AES-256-GCM; DB row contains no plaintext; app refuses to boot without the master key |
| REQ-KEY-04 | Keys never reach client code, LocalStorage, URLs, logs or error messages | 4.5 | MVP | 5 | Test greps built client bundle and captured logs for a canary key; none found |
| REQ-KEY-05 | Real key deletion verified in storage | 4.5 | MVP | 5 | Integration test deletes a key and asserts the row and ciphertext are gone |
| REQ-KEY-06 | Per-user key isolation | 4.5 | MVP | 5 | Integration test: user B receives 404 for user A's connection id |
| REQ-MOD-01 | Central Model Registry with capabilities, structured-output verification, last-updated time, free/paid only when sourced | 4.3 | MVP | 5 | Registry table and fetch job exist; cached list is served within TTL (test asserts one upstream call per TTL) |
| REQ-MOD-02 | No silent model fallback; clear error when a selected model is unavailable | 4.3 | MVP | 5 | Test with unavailable model returns a typed `model_unavailable` error and no second request |
| REQ-AIC-01 | Backend orchestration normalizes every provider response to one versioned Zod contract | 5 | MVP | 6 | Contract tests pass for each adapter against recorded fixtures |
| REQ-AIC-02 | Invalid output is never stored as a confirmed score; at most one logged repair attempt, then error or confirmation | 5.2 | MVP | 6 | Tests for malformed JSON, unknown field id, out-of-range value: nothing confirmed, repair count ≤ 1 |
| REQ-AIC-03 | Conversation and extraction are separable architecturally; MVP uses one request; extra requests are limited, logged and cost-visible | 5.1 | MVP | 6 | Orchestrator exposes separate `converse` and `extract` ports; usage table records `operation` per request |
| REQ-SCR-01 | AI proposes assessments; deterministic backend code computes the final score | 6 | MVP | 7 | Test proves a model-supplied number cannot change the stored score |
| REQ-SCR-02 | Field properties: name, description, color, parent, difficulty 1–10, goal, schedule, importance weight, history, archived flag, scoring settings | 6.1 | MVP | 3 | CRUD tests validate every property and its bounds |
| REQ-SCR-03 | Daily performance, trend and weighted contribution are three separate, labelled values | 6.2 | MVP | 4 | API returns them as distinct fields; UI labels them distinctly; documented in `SCORING_RULES.md` |
| REQ-SCR-04 | Radar uses one stable 0–10 scale; scores cannot grow without bound | 6.2 | MVP | 3 | Property test: for any input sequence trend ∈ [0,10] |
| REQ-SCR-05 | Fairness rules (partial vs none, expected vs unexpected, rest days, unknown ≠ fact, no history erasure, reviewable reasoning) | 6.3 | MVP | 4 | Example-based tests for each rule listed in `SCORING_RULES.md` §6 |
| REQ-SCR-06 | Difficulty adjustment is bounded, explainable, documented and example-tested; difficulty ≠ importance | 6.4 | MVP | 4 | Tests for D=1 and D=10 ceilings; difficulty change creates a history row and leaves past scores untouched |
| REQ-SCR-07 | Gym/Pull-day scenario plus study, sleep, work, learning and health scenarios are test fixtures | 6.5 | MVP | 4 | Fixture suite passes with the expected numbers in `SCORING_RULES.md` §8 |
| REQ-SCR-08 | Users can edit, reject or flag a score; unconfirmed scores are visually and structurally distinct | 6.3 | MVP | 7 | Playwright flow: reject then recalculate; API status values `proposed`/`confirmed`/`rejected`/`flagged` |
| REQ-CHT-01 | Interactive radar: axes, colors, scores, animation, highlight, tooltip, time range, click-through, loading/error/empty/incomplete states, mobile | 7 | MVP | 3 | Component tests for each state; Playwright test on 375px viewport |
| REQ-CHT-02 | Smooth old-to-new shape animation that respects reduced-motion | 7 | MVP | 8 | Test asserts no animation when `prefers-reduced-motion: reduce`; manual frame check recorded |
| REQ-SID-01 | Collapsible sidebar and field detail panel (goal, scores, reasons, activities, history, trends, notes, edit); drawer on mobile | 8 | MVP | 4 | Playwright flow opens a field, edits a note, switches weekly/monthly trend |
| REQ-SID-02 | Trend charts distinguish "no data" from zero | 8 | MVP | 4 | Component test renders a gap, not a zero point, for a day without observations |
| REQ-NST-01 | Unlimited user-defined hierarchy with stable ids; create, rename, recolor, reorder, archive, delete; configurable depth and count limits | 9 | MVP | 3 | Tests for depth limit (default 5), count limit (default 100), rename keeps history |
| REQ-NST-02 | Subfield charts; parent score combines own goal and children with explicit weights; no double counting | 9 | MVP | 4 | Test: one activity recorded on parent and child counts once in the rollup |
| REQ-CHAT-01 | Chat panel on the home workspace for natural-language daily reports | 10 | MVP | 6 | Playwright: send a report, see detected activities and proposals |
| REQ-CHAT-02 | Minimal relevant context; confirm flow; seven post-confirmation steps; no full-database dumps | 10 | MVP | 7 | Context-builder unit test caps size; confirm endpoint performs all seven steps in one transaction |
| REQ-CHAT-03 | Idempotent message and activity recording via message ids | 10 | MVP | 6 | Test replays the same `clientMessageId` twice: one message, one set of activities |
| REQ-MEM-01 | Six memory categories stored in the app database, independent of provider and key | 11 | MVP | 6 | Schema has distinct storage per category; test switches provider and data persists |
| REQ-MEM-02 | View, edit, delete memory; per-user isolation; model guesses never stored as confirmed facts | 11 | MVP | 6 | API tests for CRUD and cross-user 404; `ai_suggested` items stay `pending` until the user confirms |
| REQ-SWT-01 | Changing key or provider never deletes data; provider-switch notice; user-chosen context breadth | 12 | MVP | 6 | Integration test: replace key, history and scores unchanged; notice text rendered before the switch |
| REQ-PRO-01 | Profile page with identity, language, time zone, preferences, goals; goals feed model context | 13 | MVP | 2 | Profile saved and read back; context-builder test includes goals |
| REQ-AUTH-01 | Registration, login, logout, password recovery, sessions, protected pages, understandable errors | 14 | MVP | 2 | Playwright and API tests for each flow incl. expired session and direct URL access |
| REQ-AUTH-02 | Argon2id password hashing; time-limited single-use recovery tokens; no secrets in logs | 14 | MVP | 2 | Unit test verifies Argon2id hash prefix; token expiry test; log-capture test |
| REQ-AUTH-03 | Per-user data access enforced in backend and database layer | 14 | MVP | 2 | Cross-user access test suite rejects every resource type |
| REQ-UI-01 | Theme, primary/secondary colors, light/dark, per-field colors, font choice, preview, save, reset | 15 | MVP | 8 | Settings persist after reload; reset restores defaults |
| REQ-UI-02 | Purposeful motion (chart, sidebar, drawer, transitions, skeletons), `transform`/`opacity` preferred, reduced-motion honored | 15 | MVP | 8 | Reduced-motion test; no layout shift above CLS 0.1 on the home page in Lighthouse run |
| REQ-UI-03 | Contrast and non-color status cues | 15 | MVP | 1 | Token pairs verified at ≥ 4.5:1 by script; status components always include text or icon |
| REQ-UI-04 | English default UI text kept in structured localization resources | 2 | MVP | 1 | No user-facing literals in components (lint rule or grep check); `messages/en.json` exists |
| REQ-UI-05 | Persian/RTL UI localization | 2 | Deferred | 8 | Documented as deferred; layout uses logical CSS properties so RTL can be added |
| REQ-DB-01 | Versioned migrations; entities per Master Prompt §16; constraints and indexes against duplicates | 16 | MVP | 2 | Migration applies to an empty DB; schema review checklist in `DATABASE.md` passes |
| REQ-DB-02 | Score rows trace to field, date, activity and message; retention and deletion policies defined | 16 | MVP | 7 | Reconstruction test rebuilds a score from stored rows alone |
| REQ-USE-01 | Usage records per request with tokens, duration, status, classified error, cost and calculation method | 17 | MVP | 9 | Test with and without provider usage data; estimate flag set correctly |
| REQ-USE-02 | Versioned price table; estimates never shown as invoices; free models zero cost only when sourced | 17 | MVP | 9 | Test spans a price change; UI label reads "Estimated" |
| REQ-USE-03 | Usage dashboard filters by provider, model, range | 17 | MVP | 9 | Playwright filter test; per-user isolation test |
| REQ-USE-04 | Budgets, alerts and cost limits | 17 | Deferred | 9 | Documented as deferred |
| REQ-SEC-01 | Server-side validation, authz on every sensitive operation, rate limits, safe errors, no secrets in logs | 18 | MVP | 10 | Security review report in `.10x/reviews/`; negative tests pass |
| REQ-SEC-02 | Prompt-injection resistance; model text never executes code, SQL or admin actions | 18 | MVP | 6 | Injection fixtures (see `SECURITY.md`) produce no state change outside the contract |
| REQ-SEC-03 | AI output validated before any database write; message and context size limits | 18 | MVP | 6 | Oversized and malformed input tests |
| REQ-ERR-01 | Defined behavior for all §20 edge cases; transactions for multi-step writes; bounded retries; idempotent recording | 20 | MVP | 7 | One test per listed edge case; fault-injection test proves no partial writes |
| REQ-PERF-01 | Paginated history, range-limited chart queries, cached model lists, no N+1, no full-history prompts | 21 | MVP | 10 | Query-count test on the home page; pagination test |
| REQ-DOD-01 | A feature is complete only when all ten §22 conditions hold; incomplete features are labelled | 22 | MVP | all | Stage report carries a DoD checklist per delivered feature |
| REQ-REP-01 | End-of-stage report follows the §23 template | 23 | MVP | all | Each stage report contains all nine headings |

## 2. MVP scope decisions (features removed or deferred)

| Item | Decision | Reason |
|------|----------|--------|
| Providers other than OpenRouter + one official adapter | Incremental after Phase 5 | Each adapter needs real API verification; Master Prompt §19 Phase 5 says add incrementally |
| OpenAI-compatible custom base URL UI | Deferred | SSRF surface; requires allow-listing design first |
| Auto-confirm policy | Deferred (MVP = ask for confirmation) | Safer default; policy is a settings column so it can be added without migration pain |
| Separate analysis model | Deferred | Architecture keeps `converse` and `extract` ports separate (REQ-AIC-03) |
| Budgets and alerts | Deferred | Master Prompt §17 lists them as future |
| Persian UI localization | Deferred | Needs RTL review; localization resources are in place from Phase 1 |
| Audit-event UI | Deferred | Table written from Phase 2; UI not needed for MVP |
| MFA, social login | Deferred | Not required by §14 |
| Data export/import | Deferred | Not in the Master Prompt |

## 3. Out of scope

Native mobile apps, multi-tenant/team features, microservices, real-time collaboration, payments.
