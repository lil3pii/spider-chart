#!/usr/bin/env python3
"""Independent reference implementation of docs/SCORING_RULES.md (scoring-v1).

Purpose: act as an oracle. The TypeScript scoring core (Phase 3/4) must reproduce the fixture values
written to docs/fixtures/scoring-fixtures.json within +/-0.01. Keeping the oracle in a different
language prevents the implementation and its tests from sharing the same bug.

Usage: python3 scripts/oracle/reference_scoring.py > docs/fixtures/scoring-fixtures.json
"""
import json
import sys

RULES_VERSION = "scoring-v1"
HALF_LIFE_DAYS = 7.0
WINDOW_DAYS = 60
STALE_DAYS = 14
CONFIDENCE_FULL_WEIGHT = 3.0
DIFFICULTY_FLOOR = 0.80
PARTIAL_BUCKETS = (0.25, 0.5, 0.75)
DEFAULT_SELF_WEIGHT = 0.4
MAX_DAILY_DROP = 1.5  # owner decision on OQ-01: one observation can lower the trend by at most this much


def difficulty_factor(difficulty: int) -> float:
    assert 1 <= difficulty <= 10
    return DIFFICULTY_FLOOR + (1.0 - DIFFICULTY_FLOOR) * (difficulty - 1) / 9.0


def effort(completion: str, partial_ratio=None) -> float:
    if completion == "complete":
        return 1.0
    if completion == "missed":
        return 0.0
    if completion == "partial":
        assert partial_ratio in PARTIAL_BUCKETS
        return partial_ratio
    raise ValueError(f"completion '{completion}' produces no score")


def entry_score(difficulty: int, completion: str, partial_ratio=None) -> float:
    return 10.0 * difficulty_factor(difficulty) * effort(completion, partial_ratio)


def day_score(entry_scores):
    """One observation per field-day: the highest confirmed entry of that day."""
    return max(entry_scores) if entry_scores else None


def trend(observations):
    """observations: list of (age_days, score). Returns (trend, confidence) or (None, 0.0)."""
    used = [(2.0 ** (-age / HALF_LIFE_DAYS), s) for age, s in observations if 0 <= age <= WINDOW_DAYS]
    if not used:
        return None, 0.0
    total_w = sum(w for w, _ in used)
    value = sum(w * s for w, s in used) / total_w
    return value, min(1.0, total_w / CONFIDENCE_FULL_WEIGHT)


def trend_series(observations):
    """Sequential trend with the daily-drop cap. observations: list of (age_days, score) relative to today.

    Snapshots exist on observation days only. For each observation day (oldest first) the raw trend uses
    observations up to and including that day; the stored trend may fall at most MAX_DAILY_DROP below the
    previous stored trend. Rises are not capped. Returns dict with trend, raw, confidence of the latest day.
    """
    ordered = sorted(observations, key=lambda o: -o[0])  # oldest first
    prev = None
    last = None
    for age_i, _ in ordered:
        visible = [(a - age_i, sc) for a, sc in ordered if a >= age_i]
        raw, conf = trend(visible)
        stored = raw if prev is None else max(raw, prev - MAX_DAILY_DROP)
        last = {"trend": stored, "raw": raw, "confidence": conf, "capped": stored != raw}
        prev = stored
    return last


def rollup(self_trend, self_weight, children):
    """children: list of (importance, rollup_value or None). Returns rollup value or None."""
    live = [(imp, val) for imp, val in children if val is not None]
    if not live:
        return self_trend
    child_mean = sum(i * v for i, v in live) / sum(i for i, _ in live)
    if self_trend is None:
        return child_mean
    return self_weight * self_trend + (1.0 - self_weight) * child_mean


def r(x, n=4):
    return None if x is None else round(x, n)


def fixtures():
    out = {"rulesVersion": RULES_VERSION, "tolerance": 0.01, "maxDailyDrop": MAX_DAILY_DROP, "cases": []}
    C, P = "complete", "partial"

    # F1: Gym / Pull day, back missed because of fatigue (expected in the Pull plan).
    gym = trend_series([(6, entry_score(6, C)), (4, entry_score(6, C)), (2, entry_score(6, C)), (0, entry_score(6, C))])
    bic = trend_series([(7, entry_score(5, C)), (0, entry_score(5, C))])
    lats = trend_series([(10, entry_score(5, P, 0.75))])
    back_prev = trend_series([(8, entry_score(5, C)), (5, entry_score(5, C)), (2, entry_score(5, P, 0.75))])
    back_now = trend_series([(8, entry_score(5, C)), (5, entry_score(5, C)), (2, entry_score(5, P, 0.75)),
                             (0, entry_score(5, "missed"))])
    gym_roll = rollup(gym["trend"], DEFAULT_SELF_WEIGHT, [(1, bic["trend"]), (1, back_now["trend"]), (1, lats["trend"])])
    gym_roll_np = rollup(gym["trend"], DEFAULT_SELF_WEIGHT, [(1, bic["trend"]), (1, back_prev["trend"]), (1, lats["trend"])])
    out["cases"].append({
        "id": "F1-gym-pull-day",
        "description": "Gym done, biceps done, back missed (planned, fatigue), lats not mentioned",
        "expected": {
            "entryScores": {"gym": r(entry_score(6, C)), "biceps": r(entry_score(5, C)),
                            "back": r(entry_score(5, "missed")), "lats": None},
            "trend": {"gym": r(gym["trend"]), "biceps": r(bic["trend"]), "backBefore": r(back_prev["trend"]),
                      "backAfter": r(back_now["trend"]), "backAfterRaw": r(back_now["raw"]),
                      "backCapApplied": back_now["capped"], "lats": r(lats["trend"])},
            "backConfidenceAfter": r(back_now["confidence"]),
            "gymRollup": r(gym_roll),
            "gymRollupIfBackNotPlanned": r(gym_roll_np),
        },
    })
    out["cases"].append({"id": "F2-study-partial", "description": "Difficulty 7, partial 0.5, scheduled",
                         "expected": {"entryScore": r(entry_score(7, P, 0.5))}})
    out["cases"].append({"id": "F3-sleep-partial", "description": "Difficulty 4, partial 0.75",
                         "expected": {"entryScore": r(entry_score(4, P, 0.75))}})
    out["cases"].append({"id": "F4-planned-rest", "description": "Rest day: no entry, trend unchanged",
                         "expected": {"entryScore": None, "trendUnchanged": True}})
    out["cases"].append({"id": "F5-excused-illness", "description": "Scheduled, missed, excuse=illness, confirmed",
                         "expected": {"entryScore": None, "status": "excused", "trendUnchanged": True}})
    out["cases"].append({"id": "F6-duplicate-activity", "description": "Same fingerprint merges, one day observation",
                         "expected": {"observationsForDay": 1,
                                      "dayScore": r(day_score([entry_score(5, P, 0.5), entry_score(5, C)]))}})
    out["cases"].append({"id": "F7-difficulty-ceilings", "description": "Complete at D=1, 5, 10",
                         "expected": {"d1": r(entry_score(1, C)), "d5": r(entry_score(5, C)), "d10": r(entry_score(10, C))}})
    out["cases"].append({"id": "F8-learning-rollup", "description": "Learning: Python imp 2 @8.0, TypeScript imp 1 @5.0",
                         "expected": {"rollup": r(rollup(None, 0.0, [(2, 8.0), (1, 5.0)]))}})
    out["cases"].append({"id": "F9-walking-no-expectation", "description": "Difficulty 2, complete, no schedule",
                         "expected": {"entryScore": r(entry_score(2, C))}})
    # F10: single miss after three good days: raw trend would drop 3.12; the cap limits it to 1.5.
    before = trend_series([(8, 9.0), (5, 9.0), (2, 9.0)])
    after = trend_series([(8, 9.0), (5, 9.0), (2, 9.0), (0, 0.0)])
    out["cases"].append({"id": "F10-single-miss-cap", "description": "Three 9.0 days then one 0.0 day",
                         "expected": {"before": r(before["trend"]), "afterRaw": r(after["raw"]),
                                      "after": r(after["trend"]), "drop": r(before["trend"] - after["trend"]),
                                      "capApplied": after["capped"]}})
    # F11: the cap protects only against falls; a recovery is not limited.
    rec = trend_series([(6, 0.0), (0, 9.0)])
    out["cases"].append({"id": "F11-recovery-not-capped", "description": "A 0.0 day then a 9.0 day",
                         "expected": {"trend": r(rec["trend"]), "raw": r(rec["raw"]), "capApplied": rec["capped"]}})
    # F12: cap uses the previous stored trend, so repeated misses keep falling 1.5 per observation day at most.
    seq = trend_series([(10, 9.0), (8, 0.0), (6, 0.0)])
    out["cases"].append({"id": "F12-repeated-misses", "description": "9.0 then two consecutive 0.0 observation days",
                         "expected": {"after": r(seq["trend"]), "raw": r(seq["raw"])}})
    return out


if __name__ == "__main__":
    json.dump(fixtures(), sys.stdout, indent=2)
    sys.stdout.write("\n")
