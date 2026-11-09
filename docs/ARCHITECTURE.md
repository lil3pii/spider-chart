# Architecture

Produced with the principal-architect process: requirements, landscape, assumptions, trade-offs,
alternatives, recommendation, deep dive, failure modes. Decisions are numbered `D-xx` in
[TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md).

## 1. Requirements that drive the design

**Functional (hard):** hierarchical fields with per-field history; natural-language logging that turns
into validated, explainable scores; bring-your-own-key access to several AI providers; internal memory
that survives provider changes; per-user isolation.

**Non-functional (targets, see assumptions):**

| Concern | Target |
|---------|--------|
| Scale | Portfolio to small-product scale: up to ~1 000 accounts, ≤ 100 fields per account |
| Latency | Non-AI API p95 < 300 ms; chart data p95 < 200 ms; AI call timeout 30 s (configurable) |
| Consistency | Strong for scores, activities, keys (single PostgreSQL, transactions) |
| Availability | Best effort; app must stay usable with no AI connection (§12) |
| Security | Secrets encrypted; strict tenant isolation; model output treated as untrusted |
| Maintainability | One deployable, typed contracts, pure scoring core, docs in sync |

**Assumptions (used instead of interactive questions because the owner authorised an autonomous loop):**
A1 single region, single database; A2 owner is the first user and speaks Persian, UI default is English;
A3 deployment target is any Node 22 host with PostgreSQL; A4 team size is one; A5 provider calls are
user-billed (BYOK), so the app has no shared AI budget; A6 free models are best-effort and unreliable.
Any assumption proven wrong reopens the matching decision.

## 2. Existing landscape

Greenfield. The repository contained no files at Phase 0 start, so there is nothing to inherit or migrate.
Environment limits observed: Node 22, git, TypeScript 6 available; npm registry unreachable from the
build sandbox, so dependencies cannot be installed there (affects verification, recorded in README).

## 3. Key trade-offs

| Trade-off | Position taken |
|-----------|----------------|
| Simplicity vs flexibility | Modular monolith with strict internal layers instead of services |
| Model freedom vs predictable behavior | Fixed Zod contract; model proposes, deterministic code decides |
| Real-time recompute vs stored history | Store entries and snapshots; derive rollups on read; snapshots are rebuildable |
| Provider breadth vs verified quality | OpenRouter first, one official adapter second, rest incremental |
| UX friction vs safety | Ask for confirmation in MVP; auto-confirm later via a setting |

## 4. Alternatives considered

| | A. Modular monolith (Next.js full stack) | B. Next.js UI + separate API service + worker | C. SPA + BaaS (e.g. hosted Postgres + edge functions) |
|---|---|---|---|
| Components | 1 app, 1 DB | 2 apps, 1 DB, queue | 1 SPA, vendor services |
| Complexity | Lowest | Medium (deploys, auth between services) | Low initially, vendor-shaped later |
| Key handling | Server only, same process | Server only, extra network hop | Harder to guarantee keys never reach client logic |
| AI long calls | Route handler with timeout | Worker, better for long jobs | Edge function time limits |
| Failure modes | Fewer moving parts | More partial-failure cases | Vendor outages and limits |
| Fit for team of one | Best | Poor | Good, but lock-in |

**Recommendation: A.** It satisfies Master Prompt §3 ("avoid unnecessary independent services"). The
`converse`/`extract` ports and the scoring core are plain modules, so moving AI calls to a worker later
(option B) is a refactor of one boundary, not a rewrite. Anti-patterns avoided: microservices for one
developer, premature distribution, designing for scale that does not exist.

## 5. Recommended architecture

### 5.1 Layers and dependency rules

```
 Browser (React client components, no secrets)
        │  fetch /api/v1/*   (Zod-validated, envelope responses)
        ▼
 Route handlers  ── authenticate, rate-limit, validate input (contracts)
        ▼
 Services (use cases) ── transactions, authorization by userId, orchestration
   ├─► lib/scoring      pure functions, no I/O, no imports from db or ai
   ├─► lib/ai           adapters, orchestrator, context builder, repair
   ├─► lib/crypto       AES-256-GCM envelope for provider keys
   └─► Repositories ── Prisma; every query scoped by userId
        ▼
 PostgreSQL
```

Rules enforced by lint (`no-restricted-imports`) from Phase 1: components never import Prisma;
`lib/scoring` imports nothing from `lib/db` or `lib/ai`; only `lib/ai/adapters/*` know provider names;
only `lib/crypto` touches the master key.

### 5.2 Folder structure

```
src/
  app/                    App Router pages and route handlers
    (public)/             login, register, forgot-password
    (app)/                workspace (home), profile, settings/providers, usage
    api/v1/               enveloped JSON API
    api/auth/[...all]/    auth library handler (library-defined responses, see API_CONTRACTS.md §1)
    api/health/
  components/             ui/, chart/, sidebar/, chat/, forms/
  contracts/              Zod schemas and inferred types (safe for client and server)
  lib/
    scoring/              deterministic core
    ai/                   adapters/, orchestrator/, context/, repair/
    crypto/  auth/  db/  services/  http/  i18n/
  messages/en.json        all default UI strings
prisma/                   schema.prisma, migrations/, seed.ts
tests/                    unit/, integration/, e2e/
docs/  scripts/  .10x/
```

### 5.3 Core pipeline: message to chart update

```
POST /api/v1/chat/messages   {clientMessageId, conversationId, content}
 1  authenticate; rate-limit; validate (length ≤ 4 000 chars)
 2  TX1: insert Message (unique userId+clientMessageId)  ── duplicate → return stored result
 3  build context: profile goals, field tree (ids, names, difficulty, goal, schedule),
    today's schedule, last N relevant activities, latest trend scores, confirmed memory   (size-capped)
 4  adapter.send(...) with timeout          ── failure → typed error, message stays, no scores
 5  validate output against AiTurnResultV1; verify every fieldId belongs to this user
      invalid → one logged repair attempt → still invalid → store warning, no proposals
 6  TX2: store AiTurn + ActivityEvents(status proposed) + ScoreEntries(status proposed,
      computedScore from lib/scoring)  + APIUsageRecord
 7  respond: reply, detected activities, proposals with computed preview, questions
 ── user confirms (Idempotency-Key) ──
 8  TX3: mark entries confirmed; upsert DailySnapshot for affected fields and ancestors;
      apply confirmed memory candidates; write AuditEvent
 9  respond with new radar state; client animates old → new
```

Nothing from the model reaches the database except through step 5 validation and step 6 scoring code.

### 5.4 Scoring location

All numeric scoring lives in `lib/scoring`. The model supplies categorical assessments
(`complete | partial | missed | unknown | excused`), evidence and confidence — never the stored number
(D-07). Rules and worked numbers are in [SCORING_RULES.md](SCORING_RULES.md).

### 5.5 Provider layer

`AIProviderAdapter` hides provider differences (validate connection, list models, send, normalize usage,
map errors). The UI and services never branch on provider names. Contract in [API_PROVIDERS.md](API_PROVIDERS.md).

### 5.6 Authentication

Database-backed sessions through an established library with Argon2id password hashing (D-05).
A Phase 2 spike must confirm the library accepts a custom hash/verify pair; the fallback is a small
in-house session layer using hashed opaque tokens. Details in [SECURITY.md](SECURITY.md).

## 6. Failure modes

| Failure | Detection | Behavior | Recovery |
|---------|-----------|----------|----------|
| Provider key invalid or revoked | 401/403 from provider | Connection marked `invalid`; AI features paused; local data usable | User replaces key |
| Provider timeout or 5xx | Adapter timeout/status | Typed error; one bounded retry for transient 5xx/429 only | User retries; no duplicate writes (idempotency) |
| Free model rate-limited or gone | 429 / model missing | `model_unavailable` or `rate_limited`; no silent fallback | User picks another model or enables explicit fallback |
| Model returns invalid JSON | Zod validation | One repair attempt (logged); then warning, no proposals | User rephrases |
| Model invents a field id | Per-user id check | Proposal dropped; warning shown | — |
| Message submitted twice | Unique `(userId, clientMessageId)` | Return original result | — |
| Message saved, scoring fails | TX2 rollback | Message kept with status `analysis_failed`; no partial scores | Retry analysis endpoint |
| Confirm submitted twice | Idempotency-Key row | Return stored response | — |
| DB unavailable | Connection error | 503 `service_unavailable`; no partial state | Retry |
| Master encryption key missing | Boot-time check | App refuses to start (fail closed) | Operator sets env |
| Prompt injection in user text | Contract validation, no tool execution | Instructions in data have no effect outside the contract | — |
| Stale/old snapshot after correction | Version column on snapshot | Snapshots rebuilt from entries | `rebuildSnapshots(fieldId, fromDate)` |

## 7. Scalability path

Bottlenecks in order: provider latency (remove from request path with a worker, option B), snapshot
rebuild cost (incremental by date range), radar query (index on `(fieldId, localDate)`). Growth plan:
add read caching for model lists first; move AI calls to a job queue only if timeouts hurt. Design for
the next 10×, not 100×.

## 8. One-way doors (decide carefully)

| Decision | Reversibility |
|----------|---------------|
| Stable field ids and `ScoreEntry` shape | Hard to change once history exists; reviewed with the DBA notes |
| Scoring rules version stored on every row | Makes later rule changes reversible by recomputation |
| Encryption envelope with `keyVersion` | Allows rotation later without a migration of meaning |
| Auth library choice | Medium; hidden behind `lib/auth` |
| Chart library | Easy; isolated in `components/chart` |

## 9. Phase 6 notes (chat pipeline as built)

Steps 1 to 7 of section 5.3 are implemented in `src/lib/services/chat.ts`, with one refinement of step 6: validated proposals are **not** written as `ScoreEntry` or `ActivityEvent` rows. They live in `AiTurn.result` (with their backend-computed preview scores) until the confirmation step of Phase 7 creates the real rows. This keeps unconfirmed data structurally separate from scores and avoids colliding with the "one live entry per activity and field" rule. Memory suggestions are written at once as `pending` items.

Modules: `lib/ai/prompt.ts` (system prompt), `lib/ai/context.ts` (bounded context by breadth), `lib/ai/orchestrator.ts` (one call plus at most one repair), `lib/ai/proposals.ts` (ownership, dates, expectation, preview scores), `lib/scoring/plan.ts` (the assessment rules shared with manual logging).

## 10. Phase 7 notes (confirmation as built)

`confirmTurn` (`src/lib/services/confirm.ts`) is the only step that turns AI proposals into scores. It runs in one transaction that first locks the `AiTurn` row, so two confirmations can never interleave:
1. lock the analysis; 2. verify every decided proposal exists and is still pending; 3. re-plan each accepted proposal with the field's **current** difficulty and schedule; 4. create or merge one `ActivityEvent` per activity and day (fingerprint `ai:<activityKey>`); 5. write the `ScoreEntry` rows through the shared `writeEntries` (superseding earlier live entries); 6. rebuild the affected fields' snapshots; 7. mark proposals accepted or rejected and write an audit event. Parent rollups are derived on read, so no ancestor rows are written.

All score writers (manual logging, confirmation, correction) go through `src/lib/services/entry-writer.ts`.
