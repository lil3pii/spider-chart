# Phased Development Plan

Phases follow Master Prompt §19. This document adds the **requirement mapping**, the **acceptance
criteria**, and the **ordering corrections** found while checking the plan for contradictions
(see [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md), items C-01 to C-03).

Rule: a phase passes only when every acceptance criterion below is verified by a command or test
whose output is recorded in the stage report. If a criterion cannot be verified in the current
environment, the phase is reported as `implemented-unverified`, not as passed.

## Ordering corrections to the Master Prompt

| Id | Problem in the original order | Correction |
|----|-------------------------------|------------|
| C-01 | Phase 4 tests parent/child score calculation and Phase 3 draws trends from real data, but the scoring module is Phase 7 | The **pure deterministic scoring core** (`src/lib/scoring`, no AI, no I/O) is built in Phase 3 (trend and difficulty) and Phase 4 (rollup). Phase 7 adds the pipeline, confirmation workflow and correction flow on top of it |
| C-02 | Phase 3/4 need real score history before the AI chat exists (Phase 6) and mock data is forbidden | A **manual activity logging** endpoint and form are delivered in Phase 4. It uses the same scoring core and tables the AI path will use. It is also the fallback when no valid API key exists (§12) |
| C-03 | Phase 6 produces proposals that cannot be confirmed until Phase 7 | In Phase 6 proposals are stored with status `proposed` only; the confirm and correct workflow is Phase 7 |

## Phase 0 — Repository review and requirements baseline

Delivers: REQ-DOC-01, REQ-DOC-02, REQ-GEN-05, plus the baseline documents and contract drafts.

Acceptance criteria:
1. Repository inspected; result recorded in README (greenfield, no prior code).
2. README, REQUIREMENTS, ARCHITECTURE, DATABASE, SCORING_RULES, SECURITY, API_PROVIDERS, API_CONTRACTS, TEST_STRATEGY, TECHNICAL_DECISIONS, PHASES exist and are cross-linked.
3. Every requirement row has an acceptance criterion and a valid phase (`check-docs`).
4. Every Master Prompt section 2–18, 20–24 is covered by at least one requirement (`check-docs`).
5. Contradictions and ambiguities are recorded with a resolution.
6. Contract drafts under `src/contracts/` exist and use Zod-derived types only. They are syntax-checked; a full type check happens in Phase 1 after dependencies are installed.
7. No product code beyond contract drafts and the docs checker.

## Phase 1 — Project skeleton and runtime environment

Delivers: REQ-ARCH-01, REQ-ARCH-02, REQ-GEN-06, REQ-UI-03, REQ-UI-04.

Acceptance criteria:
1. `npm install` succeeds from the committed lockfile.
2. `npm run dev` serves the home route and placeholder routes for login, register, profile, settings.
3. `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` all exit 0.
4. `GET /api/health` returns the standard envelope and reports DB connectivity.
5. Design tokens defined; all text/background token pairs ≥ 4.5:1 (script).
6. Layout verified at 375, 768 and 1440 px.
7. `.env.example` lists every variable; no secret is committed.

## Phase 2 — Database and authentication

Delivers: REQ-DB-01, REQ-AUTH-01..03, REQ-PRO-01.

Acceptance criteria: initial migration applies to an empty database; register/login/logout/recovery
flows pass; wrong-password and invalid-input cases pass; expired session rejected; protected routes
redirect; cross-user access rejected for every resource type; Argon2id verified; no password or
token in captured logs.

## Phase 3 — Fields and main chart

Delivers: REQ-SCR-02, REQ-SCR-04, REQ-NST-01, REQ-CHT-01 (+ scoring core: difficulty ceiling and trend).

Acceptance criteria: field CRUD with color, difficulty 1–10, parent, goal, schedule; archive vs delete
rules enforced; rename preserves history; radar renders real data with loading, error, empty and
incomplete states; field colors consistent across components; 375 px layout works; trend property
test (always within 0–10) passes; 100-field render stays within the agreed frame budget.

## Phase 4 — Detail panel, subcharts, manual logging

Delivers: REQ-SCR-03, REQ-SCR-05..07, REQ-NST-02, REQ-SID-01, REQ-SID-02 (+ rollup in the scoring core, manual logging).

Acceptance criteria: fixture suite in `SCORING_RULES.md` §8 passes; no double counting; multi-level
hierarchy tested; archive/delete recursion tested; trends stay correct after a correction; notes CRUD.

## Phase 5 — Provider layer and API-key management

Delivers: REQ-PRV-01, REQ-KEY-01..06, REQ-MOD-01, REQ-MOD-02.

Acceptance criteria: real request through OpenRouter with a user key succeeds; invalid key, timeout,
rate-limit and unavailable model produce typed errors; key never in bundle/logs; cross-user key access
rejected; model list cached.

## Phase 6 — AI chat and memory

Delivers: REQ-AIC-01..03, REQ-CHAT-01, REQ-CHAT-03, REQ-MEM-01, REQ-MEM-02, REQ-SWT-01, REQ-SEC-02, REQ-SEC-03.

Acceptance criteria: real round trip; schema validation with at most one repair; idempotent replay;
bounded context; injection fixtures harmless; key change preserves data; conversational replies follow
the profile language while technical artifacts stay English.

## Phase 7 — Scoring engine and activity logging

Delivers: REQ-SCR-01, REQ-SCR-08, REQ-CHAT-02, REQ-DB-02, REQ-ERR-01.

Acceptance criteria: confirm/reject/flag/recalculate workflow; each score reconstructible from stored
rows; model output cannot bypass rules; fault injection shows no partial writes.

## Phase 8 — Animations and customization

Delivers: REQ-CHT-02, REQ-UI-01, REQ-UI-02 (REQ-UI-05 stays deferred).

Acceptance criteria: smooth transitions on small and large datasets; reduced-motion respected;
settings persist; contrast checked; no layout shift regressions.

## Phase 9 — Usage and cost dashboard

Delivers: REQ-USE-01..03 (REQ-USE-04 deferred).

Acceptance criteria: actual vs estimated usage labelled; price-change test; free-model handling;
failed requests recorded; cross-user isolation.

## Phase 10 — Security, final quality, release

Delivers: REQ-SEC-01, REQ-PERF-01 and release hardening.

Acceptance criteria: security review report; full unit, integration and e2e suites green; clean build
from README instructions; backup and restore rehearsed; documentation matches implementation.

## Status note (2026-10-17)

The complete pure scoring core, including rollups (planned for Phase 4), was built in Phase 3 because it has no
dependencies and is fully checkable against the oracle fixtures. Phase 4 still owns the detail panel, trend
endpoint and charts, notes, manual logging, and subchart navigation.

## Status note: Phase 5 (2026-10-19)

Delivered: OpenRouter adapter, key encryption and rotation, connection management API and UI, model registry, default-model and switch rules, bundle scan, live opt-in test. Open against the Phase 5 criteria: a real request through OpenRouter has not been run (needs the owner's key), and the second official adapter is still missing.

## Status note: Phase 6 (2026-10-20)

Delivered: chat orchestration with the `AiTurnResultV1` contract and one repair, bounded context by breadth, idempotent message pipeline with retry, proposals with backend preview scores, memory (API, UI, pending suggestions), conversations API, chat panel, usage records per call. Not delivered in this phase by design: confirming proposals (Phase 7). Open against the criteria: a real round trip through a provider has not been run.

## Status note: Phase 7 (2026-10-23)

Delivered: confirmation of AI proposals (atomic, locked, idempotent), real `ActivityEvent` and `ScoreEntry` rows from them, correction, rejection, flagging and tracing of scores, shared entry writer, accept/reject UI in the chat and review actions in the entries table. Not run yet: the integration tests that prove atomicity and reconstruction need your database. Open from Phase 6: one real round trip with a real model.
