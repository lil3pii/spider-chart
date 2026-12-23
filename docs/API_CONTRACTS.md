# Internal API Contracts (`/api/v1`)

Built with the api-contract-forge BUILD workflow. Zod schemas in `src/contracts/` are the **single source
of truth**; TypeScript types are derived with `z.infer` (no hand-written duplicates).

## 0. Project detection (planned, greenfield)

```
Language:    TypeScript (strict)
Framework:   Next.js 16, App Router route handlers
Validation:  Zod 4
ORM:         Prisma 7 (PostgreSQL, driver adapter)
Docs:        This file + Zod schemas (OpenAPI generation from Zod is optional, Phase 10)
Response:    Unified envelope helpers in src/lib/http (Phase 1)
Structure:   route handler → service → repository
Auth:        Session cookie (library), userId resolved once per request
i18n:        message keys in src/messages/en.json
```

The api-contract-forge skill has no Next.js template; the Express template's layering (validate →
service → envelope helper) is applied to route handlers.

## 1. Conventions

| Topic | Rule |
|-------|------|
| Base path | `/api/v1`. Breaking changes require `/api/v2`; additive changes do not |
| Envelope | Every response except `204` is `{ status, message, data, error }` |
| Success | `status: true`, `data` set, `error: null` |
| Failure | `status: false`, `data: null`, `error: { type, detail, traceId, errors? }` |
| Paginated list | `data = { items, total, page, limit, totalPages }`; `page` is 1-based; `limit` default 20, **max 100**; `items` is never `null` |
| Delete | `204 No Content`, empty body |
| Naming | JSON is `camelCase`; ids are UUID strings; null means null (never `""` or `{}`) |
| Dates | Instants are ISO 8601 UTC (`2026-10-17T09:30:00Z`); calendar days are `YYYY-MM-DD` in the user's timezone (`localDate`) |
| Trace | Client may send `X-Request-Id`; server generates one if absent and returns it as `traceId` and header |
| Idempotency | `Idempotency-Key` header (UUID) required on `POST /activities` and `POST /ai-turns/{id}/confirm`; chat uses `clientMessageId` in the body |
| Relations | Without `?include`, return foreign-key ids only; whitelisted dot-notation includes, max 3 levels; relations nullable, arrays empty not null |
| Rate limits | Documented `429` with `Retry-After`; limits per route group (see §4) |
| Sensitive data | Never returned: password hashes, session tokens, encrypted or plaintext provider keys |
| Exception | `/api/auth/*` is handled by the auth library and uses its own response shapes. All other routes use the envelope |

## 2. Error catalogue

| `error.type` | HTTP | Meaning |
|--------------|------|---------|
| `validation-error` | 400 | Body/query failed Zod validation; `errors[]` has `field`, `message`, `code` |
| `unauthorized` | 401 | No valid session |
| `forbidden` | 403 | Authenticated but not permitted (e.g. CSRF origin mismatch) |
| `not-found` | 404 | Also used for another user's resource (no existence leak) |
| `conflict` | 409 | Constraint violation, e.g. duplicate field name under the same parent |
| `idempotency-conflict` | 409 | Same key reused with a different request body |
| `rate-limited` | 429 | Includes `Retry-After` |
| `provider-error` | 502 | `detail` carries a closed provider error code (see API_PROVIDERS.md) |
| `provider-timeout` | 504 | Provider did not answer within the timeout |
| `service-unavailable` | 503 | Database or dependency unavailable |
| `internal-error` | 500 | Generic message only; details in server logs under `traceId` |

## 3. Endpoints

`Schema` names refer to exports in `src/contracts/`. Phase = delivery phase from PHASES.md.

| Method | Path | Phase | Request schema | Response `data` | Success | Notes |
|--------|------|-------|----------------|-----------------|---------|-------|
| GET | `/api/health` | 1 | — | `{ ok, db }` | 200 | Public; no version or secret detail |
| GET, PATCH | `/api/v1/profile` | 2 | `updateProfileRequestSchema` | `profileSchema` | 200 | Goals text included |
| GET, PATCH | `/api/v1/settings` | 2/8 | `updateSettingsRequestSchema` | `settingsSchema` | 200 | Theme identity (7) and mode, colors, font, reduced motion, `taskTickStyle`, `taskHeartColor` |
| GET | `/api/v1/fields` | 3 | `listFieldsQuerySchema` | paginated `fieldSchema` | 200 | `includeArchived`, `parentId` filters |
| POST | `/api/v1/fields` | 3 | `createFieldRequestSchema` | `fieldSchema` | 201 | Depth and count limits enforced |
| GET | `/api/v1/fields/{id}` | 3/4 | `getFieldQuerySchema` | `fieldDetailSchema` | 200 | `?include=children,settingsHistory` (whitelist, Phase 4) |
| PATCH | `/api/v1/fields/{id}` | 3 | `updateFieldRequestSchema` | `fieldSchema` | 200 | Difficulty/goal change writes a revision |
| DELETE | `/api/v1/fields/{id}` | 3 | `deleteFieldQuerySchema` | — | 204 | `mode=archive` default; `mode=delete` only without history or with `confirmHistoryLoss=true` |
| POST | `/api/v1/fields/reorder` | 3 | `reorderFieldsRequestSchema` | — | 204 | Sibling order and re-parenting |
| GET | `/api/v1/chart/radar` | 3 | `radarQuerySchema` | `radarResponseSchema` | 200 | `parentId` omitted = top level; `date` for history |
| GET | `/api/v1/fields/{id}/trend` | 4 | `trendQuerySchema` | `trendResponseSchema` | 200 | Day/week/month, range at most 366 days; gaps are absent points; week/month points carry the period's last trend and mean daily score |
| GET | `/api/v1/fields/{id}/entries` | 4 | `listEntriesQuerySchema` | paginated `scoreEntrySchema` | 200 | Reasoning, evidence, status |
| GET, POST | `/api/v1/fields/{id}/notes` | 4 | `createNoteRequestSchema` | `noteListSchema` / `noteSchema` | 200/201 | GET is paginated (`paginationQuerySchema`), newest date first |
| PATCH, DELETE | `/api/v1/notes/{id}` | 4 | `updateNoteRequestSchema` | `noteSchema` | 200/204 | |
| POST | `/api/v1/activities` | 4 | `manualActivityRequestSchema` | `activityResultSchema` (entries, affected fields, skipped items with reasons) | 201 (replay: stored status, header `idempotent-replayed: true`) | Manual logging; entries are created as `confirmed` because the user is the author; `Idempotency-Key` required; same scoring core as AI path |
| GET, POST | `/api/v1/providers/connections` | 5 | `listConnectionsQuerySchema` / `createConnectionRequestSchema` | `connectionListSchema` / `connectionSchema` | 200/201 | Key accepted on create only; responses carry only `keyMask`; at most 10 connections per user |
| PATCH, DELETE | `/api/v1/providers/connections/{id}` | 5 | `updateConnectionRequestSchema` | `connectionSchema` | 200/204 | Replace key via PATCH with new `apiKey` |
| POST | `/api/v1/providers/connections/{id}/test` | 5 | — | `connectionTestResultSchema` | 200 | Rate-limited |
| GET | `/api/v1/providers/models` | 5 | `listModelsQuerySchema` | paginated `modelSchema` | 200 | Cached; `refresh=true` rate-limited |
| PUT | `/api/v1/providers/default` | 5 | `setDefaultModelRequestSchema` | `connectionSchema` | 200 | Includes switch-context choice |
| GET, POST | `/api/v1/conversations` | 6 | `paginationQuerySchema` / `createConversationRequestSchema` | `conversationListSchema` / `conversationSchema` | 200/201 | Newest activity first |
| GET | `/api/v1/conversations/{id}/messages` | 6 | `paginationQuerySchema` | `messageListSchema` | 200 | Newest first; user messages carry their analysis (`turn`), assistant messages carry null |
| DELETE | `/api/v1/conversations/{id}` | 6 | — | — | 204 | Never deletes activities or scores |
| POST | `/api/v1/chat/messages` | 6 | `sendMessageRequestSchema` | `sendMessageResponseSchema` | 201 | `clientMessageId` idempotent: an analysed message replays with 200; a message whose analysis failed is re-analysed on retry. 409 `NO_PROVIDER` / `KEY_INVALID` when AI is not usable. 20 per minute per user |
| GET, POST | `/api/v1/memory` | 6 | `listMemoryQuerySchema` / `memoryItemInputSchema` | `memoryListSchema` / `memoryItemSchema` | 200/201 | User-written items are confirmed; filters `status`, `category`; at most 200 items |
| PATCH, DELETE | `/api/v1/memory/{id}` | 6 | `updateMemoryRequestSchema` | `memoryItemSchema` | 200/204 | The only status change is `pending` to `confirmed` (source becomes `user_confirmed`) |
| POST | `/api/v1/ai-turns/{id}/confirm` | 7 | `confirmTurnRequestSchema` | `confirmTurnResponseSchema` | 200 | `Idempotency-Key` required. One transaction with a row lock. A proposal that is not pending returns 409 `ALREADY_DECIDED`; accepted proposals that can no longer be recorded come back in `skipped` |
| PATCH | `/api/v1/scores/{id}` | 7 | `correctScoreRequestSchema` | `scoreEntrySchema` | 200 | Supersedes the old entry, never mutates it; the same rules apply (`NO_EXPECTATION`, `PLANNED_REST`, `NOT_EXCUSABLE`); a reason is required |
| POST | `/api/v1/scores/{id}/reject` and `/flag` | 7 | `scoreActionRequestSchema` | `scoreEntrySchema` | 200 | Rejected and flagged entries stay in the history but stop counting; only a confirmed score can be flagged |
| GET | `/api/v1/scores/{id}/trace` | 7 | — | `scoreTraceSchema` | 200 | Message, activity and earlier versions of a score, plus its recomputation from the stored row |
| GET | `/api/v1/usage/summary`, `/api/v1/usage/records` | 9 | `usageQuerySchema` | `usageSummarySchema` / paginated `usageRecordSchema` | 200 | Provider, model, range filters |
| GET, POST | `/api/v1/tasks` | 10 | `dailyTaskQuerySchema` / `createDailyTaskRequestSchema` | `dailyTaskListSchema` / `dailyTaskSchema` | 200/201 | Daily to-do list, unscored and separate from fields. `?date=YYYY-MM-DD` picks the day; GET returns `{ date, items }` oldest first; titles are trimmed to 1-200 characters; strict contract |
| PATCH, DELETE | `/api/v1/tasks/{id}` | 10 | `updateDailyTaskRequestSchema` | `dailyTaskSchema` | 200/204 | Tick a task done or back (`done`; `completedAt` is set or cleared only when the tick changes), rename it, or move it to another day; owner-only (404 otherwise) |

## 4. Rate limits (initial values, tuned in Phase 10)

| Group | Limit |
|-------|-------|
| Login, register, reset | 5 per minute per IP and per email |
| Connection test, model refresh | 6 per minute per user |
| Chat messages | 20 per minute per user |
| Other reads and writes | 120 per minute per user |

## 5. Contract compliance checklist (api-contract-forge)

Status at Phase 0 is **design-level**; implementation items are verified when each route exists.

| Check | Phase 0 status |
|-------|----------------|
| Validation schema exists for every POST/PATCH body in the table | PASS (drafted in `src/contracts`, syntax-checked) |
| All types derived from schemas | PASS (no duplicate type declarations) |
| Standard envelope and pagination shapes defined | PASS (`common.ts`) |
| Error format consistent, `traceId` present | PASS (`common.ts`) |
| No raw `NextResponse.json` in handlers | PENDING (enforced by lint rule in Phase 1) |
| Auth on all protected routes | PENDING (Phase 2) |
| List `limit` bounded at 100 | PASS in schema; enforced when routes exist |
| Sensitive fields excluded from responses | PASS in schema design (`connectionSchema` has no key fields) |
| 429 documented | PASS (§1, §4) |
| `X-Request-Id` and `Idempotency-Key` documented | PASS (§1) |
| Timestamps in responses | PASS (`createdAt`, `updatedAt` on entity schemas) |
| Swagger/OpenAPI generated | DEFERRED to Phase 10 (generate from Zod) |
