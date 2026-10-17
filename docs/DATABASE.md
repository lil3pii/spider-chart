# Database Design

PostgreSQL, managed with Prisma migrations (Prisma 7 conventions, see D-03). This is a **design**: the
Prisma schema is written in Phase 2 and must match this document; any difference is a documentation bug.

## 1. Data model summary

All ids are `uuid` (generated in the application as UUIDv7 for index locality). Every user-owned table has
`userId` and every query is scoped by it. Timestamps are `timestamptz`. Calendar days are stored as
`localDate` (`date`, the user's local day when the event happened) next to `occurredAt` (UTC).

| Entity | Purpose | Key columns | Key constraints |
|--------|---------|-------------|-----------------|
| `User` | Account | email (citext), emailVerified, createdAt | unique(email) |
| `UserProfile` | Display name, language, timezone, goals text, AI feedback style | userId PK/FK, preferredLanguage, timezone | 1:1 with User |
| `UserSettings` | UI theme, colors, font, reduced-motion, confirmation policy | userId PK/FK, json settings, `confirmPolicy` | 1:1 with User |
| `Session` / `Account` / `Verification` | Owned by the auth library (D-05) | per library schema | per library |
| `AIProviderConnection` | One saved key | provider, label, encryptedKey (bytea), keyVersion, keyLast4, status, lastError, lastValidatedAt, isDefault | unique(userId,label); partial unique(userId) where isDefault |
| `ModelCatalog` | Model registry | provider, modelId, displayName, capabilities json, structuredOutput enum, enabled, isFree (nullable), fetchedAt | unique(provider, modelId) |
| `Conversation` | Chat thread | userId, title, createdAt | — |
| `Message` | Stored chat message | conversationId, role, content, clientMessageId, status, provider, modelId | unique(userId, clientMessageId) |
| `AiTurn` | Validated structured result per user message (extra to §16, needed to hold proposals) | messageId, schemaVersion, validationStatus, repairCount, resultJson | unique(messageId) |
| `MemoryItem` | Profile/goal/long-term memory | category enum(6), content, source enum, status enum(pending,confirmed), updatedAt | index(userId, category) |
| `Field` | Hierarchy node | parentId (self FK), depth, sortOrder, name, description, color, difficulty, importanceWeight, selfWeight, goalText, scheduleJson, scoringJson, archivedAt | check(difficulty 1–10); check(importanceWeight 0.5–2); check(depth ≤ limit); unique(userId, parentId, name) where archivedAt is null |
| `FieldSettingsRevision` | History of difficulty/goal/weight changes | fieldId, changedAt, before json, after json | append only |
| `ActivityEvent` | One real-world activity (root) | messageId nullable, localDate, occurredAt, description, fingerprint, status, source enum(ai,manual) | unique(userId, fingerprint) |
| `ScoreEntry` | Assessment of one field for one activity | fieldId, activityEventId, localDate, completion, partialRatio, expectation, excuseCategory, difficultyApplied (difficulty used at computation time), computedScore, rulesVersion, status, reasoning, evidence json, confidence, supersedesId | unique(activityEventId, fieldId) where status not in (rejected, superseded); check(computedScore 0–10) |
| `DailySnapshot` | Derived trend/rollup per observation day (rebuildable, sequential because of the drop cap) | fieldId, localDate, trendScore (stored, capped), rawTrendScore (uncapped), confidence, selfScore, rollupScore, rulesVersion, observationCount | PK(fieldId, localDate) |
| `FieldNote` | Dated notes | fieldId nullable, localDate, body | index(userId, localDate) |
| `APIUsageRecord` | One provider request | connectionId, provider, modelId, operation enum, inputTokens, outputTokens, status, errorClass, durationMs, cost, costBasis enum(actual,estimated,none), priceRecordId | index(userId, createdAt) |
| `ModelPricingRecord` | Versioned prices | provider, modelId, inputPer1M, outputPer1M, currency, effectiveFrom, effectiveTo, source | unique(provider, modelId, effectiveFrom) |
| `AuditEvent` | Important changes | actorId, action, entityType, entityId, metadata json | append only |
| `IdempotencyRecord` | Replay of confirm/mutating calls | userId, key, requestHash, responseJson, expiresAt | unique(userId, key) |

## 2. Access patterns and volume

| Pattern | Frequency | Query shape | Support |
|---------|-----------|-------------|---------|
| Radar for top-level fields | every page load | latest `DailySnapshot` ≤ date per top-level field | index `(fieldId, localDate desc)`; ≤ 20 rows |
| Field trend | on field open | snapshots by `fieldId` and date range | same index; range-limited, paginated |
| Field tree | every page load | all non-archived fields of user | index `(userId, parentId)`; ≤ 100 rows |
| Chat window | per message | last N messages of a conversation | index `(conversationId, createdAt desc)` |
| Context builder | per message | last activities for relevant fields | index `(userId, localDate desc)` on `ActivityEvent` |
| Usage dashboard | on demand | group by provider/model/day within range | index `(userId, createdAt)` |

Estimated volume per active user per year: ~1 500 activity events, ~4 000 score entries, ~7 000 snapshots,
~3 000 messages. At 1 000 users that is single-digit millions of rows: ordinary indexed PostgreSQL, no
partitioning. Re-evaluate at 100× growth.

## 3. Design decisions with trade-offs

| Decision | Alternative | Why |
|----------|-------------|-----|
| Parent rollups are **computed on read/snapshot**, never stored as score entries | Insert propagated rows on the parent | Prevents double counting by construction (REQ-NST-02) |
| `DailySnapshot` is a derived cache with `rulesVersion` | Compute trend on every request | Fast radar; rebuildable if rules change, so snapshots are never the source of truth |
| `ScoreEntry` is append-and-supersede | Update in place | Corrections keep history and allow reconstruction (REQ-DB-02) |
| `parentId` + `depth` | Materialized path / closure table | ≤ 100 nodes per user; simple recursive CTE is enough |
| JSONB only for schedule, settings, evidence, capabilities | JSON everywhere | Core facts that are queried or constrained stay relational |
| Soft archive for fields with history | Hard delete | History must survive (REQ-NST-01); hard delete allowed only for fields with no entries, or with explicit "delete with history" confirmation |

## 4. Retention and deletion

| Data | Policy |
|------|--------|
| Account deletion | Hard-deletes all user rows in one transaction; audit row keeps only a hashed user id |
| Provider key deletion | Row deleted immediately; verified by test |
| Messages | Kept until user clears conversation; clearing never deletes activities or scores |
| Memory summarization | Never deletes activities or scores (§11) |
| `IdempotencyRecord` | Expires after 24 h; purged by a scheduled cleanup |
| `APIUsageRecord` | Kept 13 months by default, configurable |
| `AuditEvent` | Kept 24 months |

## 5. Migration safety plan

Rules for every migration (DBA checklist):
1. Additive first: add nullable column → backfill → add constraint in a later migration.
2. No destructive change and data change in the same migration.
3. Each migration has a written rollback note in `prisma/migrations/<name>/ROLLBACK.md`.
4. Test against an empty database (Phase 2 gate) and against a seeded database with realistic volume (Phase 10 gate).
5. Add indexes with `CREATE INDEX CONCURRENTLY` once tables hold real data (Prisma raw migration).
6. Backups: `pg_dump` before each release migration; restore rehearsal in Phase 10.

Initial migration (Phase 2) rollback: drop schema objects in reverse dependency order; safe because it runs on an empty database.

## 6. Review checklist (Phase 2 gate)

- [ ] Every table has a primary key and, where user-owned, an index starting with `userId` or reachable by a user-scoped join
- [ ] Every foreign key declares `ON DELETE` behavior deliberately
- [ ] Check constraints exist for difficulty, weights, score ranges, depth
- [ ] Unique constraints implement idempotency (`clientMessageId`, `fingerprint`, `(activityEventId, fieldId)`)
- [ ] No N+1 patterns in repositories (query-count test)
- [ ] `EXPLAIN` captured for radar, trend and context queries on seeded data
- [ ] Cross-user access test exists per table
