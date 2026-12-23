# Scoring Rules (`scoring-v2`)

Principle (Master Prompt §6): **the AI interprets events and proposes an assessment; deterministic,
testable backend code calculates the score.** The model never supplies a number that is stored.

All constants live in one module, `src/lib/scoring/constants.ts` (Phase 3). The same version string,
`scoring-v2`, is stored on every `ScoreEntry` and `DailySnapshot` so that rules can change later
without silently rewriting history.

An independent oracle, `scripts/oracle/reference_scoring.py`, implements these rules in a second
language and produces `docs/fixtures/scoring-fixtures.json`. The TypeScript core must reproduce every
fixture value within ±0.01 (acceptance test for Phase 4).

## 1. Three separate scores

| Score | Meaning | Range | Where it lives |
|-------|---------|-------|----------------|
| **Daily performance score** `S` | How well one field went on one day against its goal and expectation | 0–10 | `ScoreEntry.computedScore`, one observation per field-day |
| **Trend score** `T` | The field's current standing from its own history | 0–10 | `DailySnapshot.trendScore` |
| **Weighted contribution** | How many of a parent's 0–10 points come from each child (and from the parent itself) | 0–10, sums to the parent rollup | derived on read |

The radar axis shows the **rollup** `R` of a top-level field (equals `T` when the field has no children).
The UI labels the three values differently and never merges them into one unexplained number.

## 2. What the model may propose

For each affected field the model returns an assessment, not a score:

| Input | Values | Notes |
|-------|--------|-------|
| `completion` | `complete`, `partial`, `missed`, `unknown`, `excused` | `unknown` means the user did not say |
| `partialRatio` | `0.25`, `0.5`, `0.75` | Only with `partial`; any other value is rejected by validation |
| `excuseCategory` | `illness`, `injury`, `emergency`, `fatigue`, `other` | Only meaningful with `missed`/`excused` |
| `evidence` | quoted fragments of the user's message | Required for every proposal |
| `reasoning` | short text in the user's language | Required, shown in the UI |
| `confidence` | 0–1 | Used only for the confirmation prompt, never in the formula |

**Expectation is not chosen by the model.** The backend derives it from data the user owns:

| Expectation | Derived from |
|-------------|--------------|
| `scheduled` | Field schedule or the day's session plan contains this field (e.g. "Pull day" plan lists biceps, lats, back) |
| `committed` | A confirmed commitment record exists for the day |
| `planned_rest` | Schedule marks the day as rest |
| `none` | Nothing above applies |

## 3. Daily performance score

```
effort E      = 1.0 (complete) | partialRatio (partial) | 0.0 (missed)
difficulty δ  = 0.80 + 0.20 × (D − 1) / 9          D = field difficulty, integer 1–10
S             = 10 × δ × E                          always within 0–10
```

Difficulty therefore sets the **ceiling** a day can reach: D=1 → 8.00, D=5 → 8.89, D=10 → 10.00.
It never multiplies a score beyond 10, so choosing a hard goal does not generate unlimited points.
Importance weight is **not** used here; it only affects rollups (§6). Difficulty and importance stay separate.

Which entries exist for a field-day:

| Situation | Entry created? | `E` |
|-----------|----------------|-----|
| `complete` or `partial`, any expectation | Yes | per formula (credit even if not expected) |
| `missed` and expectation `scheduled` or `committed` | Yes | 0 |
| `missed` and expectation `none`, **stated by the user** (manual log, correction, or an accepted AI proposal) | Yes | 0 — the user's own statement counts |
| `missed` and expectation `none`, inferred by the model only | **No** | — nothing was expected |
| `planned_rest`, user rested | **No** | — |
| `unknown` | **No**; the question goes to `missing_information` | — |
| `excused` (`illness`, `injury`, `emergency`) with expectation and **user confirmation** | Entry stored with status `excused`, **excluded** from trend | — |
| `missed` with `fatigue` or `other` | Yes, counts as a miss; the explanation is kept in reasoning | 0 |

**One observation per field-day:** if several confirmed entries exist for the same field and day, the
day's score is the **highest** of them. A later completion therefore overrides an earlier miss the same
day, and two sessions never inflate or dilute each other.

## 4. Trend score

A field with no data sits on the **neutral baseline** of 5. Each observation contributes a signed surplus
relative to that baseline; the decayed average surplus is damped by how much history stands behind it
("settling"), and a daily-drop cap limits how fast a stored trend can fall (owner decision on OQ-01):

```
delta_i   = ( S_i − 5 ) / 5                              signed surplus vs the baseline 5, within −1..+1
weight_i  = 2 ^ ( − age_i / 7 )                          age_i = whole local days between observation i and the snapshot day
window    = observations with age ≤ 60 days
avg_d     = Σ weight_i × delta_i / Σ weight_i           over observations up to and including day d
settle_d  = min( 1, Σ weight_i / 5 )                     SETTLING_DAYS = 5
raw_d     = clamp( 5 + avg_d × 5 × settle_d , 0 , 10 )   before the drop cap (stored as rawTrendScore)
T_d       = raw_d                                        for the first observation
T_d       = max( raw_d , T_prev − 1.5 )                  afterwards (MAX_DAILY_DROP = 1.5)
confidence = min(1, Σ weight_i / 3)
```

Why the baseline and settling: one good day out of a month must not read as a month of progress. A single
fresh observation weighs 1, so it moves the line by only a fifth of the available range; a field approaches
its real level after roughly `SETTLING_DAYS` observations, and a perfect history still converges to the
field's difficulty ceiling. A good day moves the line above 5, a miss moves it below 5, so the chart always
has room to move in both directions.

Snapshots exist on observation days. `T_prev` is the previous stored snapshot of the same field, so the
computation is sequential: after a correction, snapshots are rebuilt forward from the corrected day. The
cap limits **falls only**; rises are not limited. Both `T_d` and `raw_d` are stored (`rawTrendScore`) so a
capped day is visible and explainable. The trend at a later date is the latest snapshot at or before it.

Properties (each is a unit or property test):
- `T` and `raw` are always within 0–10.
- Days without an observation are **absent**, not zero: they do not enter the mean and do not lower `T`.
- `T` is undefined (no data) when the window has no observation. Charts draw the field at the neutral
  baseline as a hollow marker, never as a zero (REQ-SID-02).
- Chart scale (`chartScale`): it stays at 10 while any axis has room, and opens up by whole steps of 10 only
  once every drawn value is already pinned at the top.
- A field whose newest observation is older than 14 days is flagged `stale`; the number is not changed. After 60 days with no observation the trend is undefined (no data).
- One observation can lower a stored trend by at most 1.5 points (`MAX_DAILY_DROP`), whatever the amount of history.
- One new observation with weight 1 changes `T` by at most `|S − T_prev| / (1 + W_prev)` where `W_prev` is the prior total weight. More history means more resistance to any single day.

## 5. Fairness rules and the tests that prove them (REQ-SCR-05)

| # | Rule | Test case |
|---|------|-----------|
| R1 | A completed activity is scored by its criteria | F2, F7 |
| R2 | Partial completion is scored above a miss and below complete | F2, F3 |
| R3 | A miss counts when the activity was scheduled or committed, or when the user states the miss (manual log, correction, accepted proposal) | F1 (back), F9 |
| R4 | No penalty for activities with no goal or expectation | F1 (not planned counterfactual), F9 |
| R5 | A planned rest day is never a failure | F4 |
| R6 | Unknown stays unknown: no entry, a question is asked | F1 (lats), F3 clarification step |
| R7 | The user's explanation is evidence; only `illness`, `injury`, `emergency` can excuse, and only after confirmation. Fatigue is recorded but does not excuse | F1 (fatigue), F5 |
| R8 | One bad day cannot erase history: bounded influence and the 1.5-point daily drop cap (§4) | F10, F12 |
| R9 | Every score carries evidence and reasoning | contract test: proposals without evidence are rejected |
| R10 | Users can edit, reject or flag any score | Phase 7 e2e |
| R11 | Only `confirmed` entries feed snapshots; `proposed` entries are shown as unconfirmed | integration test |
| R12 | A retry or duplicate submission records nothing twice | idempotency tests (§7) |

## 6. Parent rollup and weighted contribution

```
R(f)  = selfWeight × T_self(f) + (1 − selfWeight) × Σ importance_c × R(c) / Σ importance_c      over children c that have data
```

Edge cases: no children with data → `R = T_self`; no own data → `R` = importance-weighted mean of children;
no data anywhere → undefined. `selfWeight` defaults to 0.4 when the parent has its own goal or schedule and
to 0 when it has neither (pure rollup). Importance is bounded to 0.5–2.0 and defaults to 1.0.

Weighted contribution of child `c` to its parent, in parent points:
`contribution(c) = (1 − selfWeight) × importance_c / Σ importance × R(c)`; adding the parent's own part
`selfWeight × T_self` gives exactly `R(parent)`. The UI shows this decomposition so the user can see
where a parent's number comes from.

**No double counting.** One real-world activity is one `ActivityEvent`. Each field it touches gets its own
`ScoreEntry` linked to that event. **No entry is ever created for a parent because a child was scored.**
The parent's rollup is computed from the children's trends at read/snapshot time, so a single workout
cannot enter the parent twice. The parent's own entry exists only when the user's own goal for the parent
was assessed (e.g. "went to the gym").

## 7. Idempotency and corrections

- `ActivityEvent.fingerprint = sha256(userId | localDate | normalized activity key)`; a second report of
  the same activity the same day updates the same event (new `ScoreEntry` supersedes the old one).
- `clientMessageId` makes message submission idempotent; `Idempotency-Key` makes confirmation idempotent.
- Editing or rejecting a score never mutates history: the entry is superseded or marked `rejected`, and
  snapshots from the affected date forward are rebuilt from `confirmed` entries.
- Changing a field's difficulty, goal or weights writes a `FieldSettingsRevision`. Existing entries keep
  the score they were computed with and the `difficultyApplied` that was used (column on `ScoreEntry`,
  see [DATABASE.md](DATABASE.md)). Past results are never silently rewritten.

## 8. Worked examples (fixtures)

Values come from the oracle; tolerance ±0.01.

**F1 — Gym, Pull day.** User: "I went to the gym today. It was Pull day. I trained biceps, but I couldn't train my back because I was tired."
Fields: Gym D=6 (selfWeight 0.4), Biceps D=5, Back D=5, Lats D=5, all importance 1. Pull plan = biceps, lats, back.

| Field | Assessment | Expectation | Entry score |
|-------|------------|-------------|-------------|
| Gym | complete | scheduled | 9.11 |
| Biceps | complete | scheduled (Pull plan) | 8.89 |
| Back | missed, reason fatigue | scheduled (Pull plan) | 0.00 (reasoning keeps "tired") |
| Lats | not mentioned → `unknown` | scheduled | **no entry**, question asked |
| All other fields | — | — | untouched |

Resulting trends: Gym 7.50, Biceps 6.17, Lats 5.33 (one earlier observation), Back 6.34 → **5.10**. The drop cap does not bind on that day (`backCapApplied` false); confidence 0.96.
Gym rollup = 0.4 × 7.50 + 0.6 × mean(6.17, 5.10, 5.33) = **6.32**.
Counterfactual: if Back was **not** in the plan the model would not propose a miss, Back stays 6.34 and Gym rollup is **6.57**.
The positive Gym score is not erased, no other field is touched.

| Case | Setup | Expected |
|------|-------|----------|
| F2 Study | D=7, scheduled, partial 0.5 | 4.67 |
| F3 Sleep | D=4, "slept less than usual" → question; after "5.5 h of 7" → partial 0.75 | 6.50 (no entry before clarification) |
| F4 Rest | schedule marks rest, user rested | no entry, trend unchanged |
| F5 Illness | scheduled, missed, `illness`, confirmed | status `excused`, trend unchanged |
| F6 Duplicate | partial 0.5 then complete, same fingerprint | one observation, day score 8.89 |
| F7 Ceilings | complete at D=1 / 5 / 10 | 8.00 / 8.89 / 10.00 |
| F8 Learning rollup | parent without own goal; Python importance 2 @ 8.0, TypeScript importance 1 @ 5.0 | 7.00 |
| F9 Walking | D=2, no schedule, complete | 8.22 |
| F10 One miss | three 9.0 days then one 0.0 day | before 6.84 → raw and stored **5.51** (drop 1.33; cap not needed) |
| F11 Recovery | a 0.0 day then a 9.0 day | 5.25, no cap on rises |
| F12 Repeated misses | 9.0 then two consecutive 0.0 observation days | 3.72 (raw 3.72; settling spreads the fall) |

## 9. Constants (single module)

| Constant | Value |
|----------|-------|
| `RULES_VERSION` | `scoring-v2` |
| `HALF_LIFE_DAYS` | 7 |
| `WINDOW_DAYS` | 60 |
| `STALE_DAYS` | 14 |
| `CONFIDENCE_FULL_WEIGHT` | 3 |
| `MAX_DAILY_DROP` | 1.5 |
| `NEUTRAL_BASELINE` | 5 |
| `SETTLING_DAYS` | 5 |
| `DIFFICULTY_FLOOR` | 0.80 |
| `PARTIAL_BUCKETS` | 0.25, 0.5, 0.75 |
| `DEFAULT_SELF_WEIGHT` | 0.4 (0 without own goal) |
| `IMPORTANCE_RANGE` | 0.5–2.0 |

## 10. Known limitations and open questions for the owner

- **OQ-01 RESOLVED (owner, 2026-10-17):** a per-observation drop cap of 1.5 points is adopted (`MAX_DAILY_DROP`). Cost accepted: snapshots are path-dependent and are rebuilt sequentially after corrections. Residual concern: repeated misses still fall 1.5 per observation day (F12), which is the intended behavior.
- **OQ-02 Difficulty can be inflated by the user** (setting every field to 10 raises ceilings). Mitigation in the current rules: difficulty changes are logged and marked on charts. A difficulty "budget" is deferred.
- **OQ-03 Numeric goals** (hours slept, minutes studied) are mapped by the model to a partial bucket in v1. A `measured` value computed by the backend is a candidate for a later rules version.
- **OQ-04 Streaks and consistency bonuses** are not modelled in v1.

## 11. Implementation map

| Rule | Code | Verified by |
|------|------|-------------|
| Daily score, difficulty ceiling, effort buckets, day merge | `src/lib/scoring/entry.ts` | `tests/unit/scoring.test.ts` against fixtures F2, F3, F6, F7, F9 |
| Trend with half-life, window, drop cap, staleness | `src/lib/scoring/trend.ts` | fixtures F1, F10, F11, F12, property test over 300 random histories |
| Rollup, contributions, tree, no double counting | `src/lib/scoring/rollup.ts` | fixtures F1, F8, contribution-sum test, cycle test |
| Snapshot rebuild from confirmed entries | `src/lib/services/snapshots.ts` | `tests/integration/radar.test.ts` |
| Radar read model | `src/lib/services/radar.ts` | `tests/integration/radar.test.ts` |
| Constants | `src/lib/scoring/constants.ts` | version and cap asserted equal to the fixtures file |

Display-only additions made while building the radar (they never change a score): the confidence shown on a parent
is the stronger of its own confidence and the importance-weighted mean of its live children; a parent is `stale`
only when every contributing source is stale; `observationCount` sums the contributing sources.

## 12. Manual logging rules (implemented in `src/lib/services/activities.ts`)

Manual entries are created by the user, so scored entries are stored as `confirmed` at once. Expectation is derived
by `src/lib/fields/expectation.ts` from the weekly schedule and session plans, never taken from the request.

| Item sent | Expectation derived | Result |
|-----------|--------------------|--------|
| `complete` / `partial` | any | Scored entry (credit even when nothing was expected) |
| `missed` | scheduled | Entry with score 0; reason is kept |
| `missed` + illness, injury or emergency | scheduled | Entry `excused`, no score, not in the trend |
| `missed` + fatigue or other | scheduled | Entry with score 0 (not excused) |
| `missed` | none | Entry with score 0 — manual logging is the user's own statement |
| `missed` | planned rest | Skipped (`planned_rest`) |
| `excused` without an excusing category | any | Rejected with `NOT_EXCUSABLE` |
| `unknown` | any | Skipped (`unknown`) |

If every item is skipped the request is rejected with the reasons. Re-reporting the same activity on the same day
(same normalized description) supersedes the old entries instead of adding new ones. Future days are rejected.
Entries and the affected fields' snapshots are written in one transaction.

## 13. The AI path uses the same rules (implemented in `src/lib/ai/proposals.ts`)

The model's output is an assessment per field. For each one the backend derives the day (today unless the user clearly named an earlier day within the last 31 days; future or older days are ignored), derives the expectation from the schedules, and applies `planAssessment`, the same function manual logging uses (section 12). Differences by design:
- `unknown` proposals are dropped silently (the reply or `missingInformation` already asks).
- `excused` with a reason that cannot excuse (fatigue, other, none) is treated as a plain miss, with a note, instead of an error.
- A miss that would be skipped (nothing expected, rest day) produces a note explaining why, not a proposal.
- Every proposal is `requiresConfirmation: true` (policy `ask_always`); the model cannot lower it. Preview scores are for display; nothing is recorded until confirmation (Phase 7).

## 14. Confirmation, review and reconstruction (Phase 7)

- **Confirmation re-plans.** A proposal's preview score is for display. On acceptance the backend plans the assessment again with the field's current difficulty and the schedule as it is now (section 12 rules). If the result is a skip (nothing expected any more, rest day) or the field was archived, nothing is recorded and the proposal is reported as skipped.
- **Review.** A correction supersedes the entry and is planned with the same rules and the field's current difficulty (stored on the new entry as `difficultyApplied`); a correction to `unknown` is refused (reject the score instead). Reject and flag change only the status. Flagged and rejected entries do not feed snapshots (R11).
- **Trend consistency.** After any change the field's snapshots are rebuilt from the confirmed entries from the first observation (the 1.5 cap is path dependent), in the same transaction. Tested against a clean `buildTrendSnapshots` recomputation.
- **Reconstruction (REQ-DB-02).** Every stored score equals `scoreFromAssessment(difficultyApplied, completion, partialRatio)`; `GET /scores/{id}/trace` returns the recomputation, the activity, the originating chat message and the chain of earlier versions. A later change of difficulty never rewrites a recorded score.
