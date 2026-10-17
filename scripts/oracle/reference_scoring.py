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
    out = {"rulesVersion": RULES_VERSION, "tolerance": 0.01, "cases": []}

    # F1: Gym / Pull day, back missed because of fatigue (expected in the Pull plan).
    gym_t, _ = trend([(6, entry_score(6, "complete")), (4, entry_score(6, "complete")),
                      (2, entry_score(6, "complete")), (0, entry_score(6, "complete"))])
    bic_t, _ = trend([(7, entry_score(5, "complete")), (0, entry_score(5, "complete"))])
    lats_t, _ = trend([(10, entry_score(5, "partial", 0.75))])
    back_prev, _ = trend([(7, entry_score(5, "complete")), (4, entry_score(5, "complete")),
                          (1, entry_score(5, "partial", 0.75))])
    back_now, back_conf = trend([(8, entry_score(5, "complete")), (5, entry_score(5, "complete")),
                                 (2, entry_score(5, "partial", 0.75)), (0, entry_score(5, "missed"))])
    gym_roll = rollup(gym_t, DEFAULT_SELF_WEIGHT, [(1, bic_t), (1, back_now), (1, lats_t)])
    gym_roll_not_planned = rollup(gym_t, DEFAULT_SELF_WEIGHT, [(1, bic_t), (1, back_prev), (1, lats_t)])
    out["cases"].append({
        "id": "F1-gym-pull-day",
        "description": "Gym done, biceps done, back missed (planned, fatigue), lats not mentioned",
        "expected": {
            "entryScores": {"gym": r(entry_score(6, "complete")), "biceps": r(entry_score(5, "complete")),
                            "back": r(entry_score(5, "missed")), "lats": None},
            "trend": {"gym": r(gym_t), "biceps": r(bic_t), "backBefore": r(back_prev),
                      "backAfter": r(back_now), "lats": r(lats_t)},
            "backConfidenceAfter": r(back_conf),
            "gymRollup": r(gym_roll),
            "gymRollupIfBackNotPlanned": r(gym_roll_not_planned),
        },
    })

    # F2: Study, scheduled 2 h, did about half.
    out["cases"].append({"id": "F2-study-partial", "description": "Difficulty 7, partial 0.5, scheduled",
                         "expected": {"entryScore": r(entry_score(7, "partial", 0.5))}})
    # F3: Sleep after clarification (5.5 h of 7 h goal -> bucket 0.75).
    out["cases"].append({"id": "F3-sleep-partial", "description": "Difficulty 4, partial 0.75",
                         "expected": {"entryScore": r(entry_score(4, "partial", 0.75))}})
    # F4: Planned rest day produces no entry.
    out["cases"].append({"id": "F4-planned-rest", "description": "Rest day: no entry, trend unchanged",
                         "expected": {"entryScore": None, "trendUnchanged": True}})
    # F5: Excused miss (illness) produces no scored observation.
    out["cases"].append({"id": "F5-excused-illness", "description": "Scheduled, missed, excuse=illness, confirmed",
                         "expected": {"entryScore": None, "status": "excused", "trendUnchanged": True}})
    # F6: Duplicate report same day, same activity fingerprint.
    out["cases"].append({"id": "F6-duplicate-activity", "description": "Same fingerprint merges, one day observation",
                         "expected": {"observationsForDay": 1,
                                      "dayScore": r(day_score([entry_score(5, "partial", 0.5),
                                                               entry_score(5, "complete")]))}})
    # F7: Difficulty ceilings.
    out["cases"].append({"id": "F7-difficulty-ceilings", "description": "Complete at D=1, 5, 10",
                         "expected": {"d1": r(entry_score(1, "complete")), "d5": r(entry_score(5, "complete")),
                                      "d10": r(entry_score(10, "complete"))}})
    # F8: Parent without own goal (selfWeight 0): importance-weighted children.
    out["cases"].append({"id": "F8-learning-rollup", "description": "Learning: Python imp 2 @8.0, TypeScript imp 1 @5.0",
                         "expected": {"rollup": r(rollup(None, 0.0, [(2, 8.0), (1, 5.0)]))}})
    # F9: Everyday habit with no expectation: credit only.
    out["cases"].append({"id": "F9-walking-no-expectation", "description": "Difficulty 2, complete, no schedule",
                         "expected": {"entryScore": r(entry_score(2, "complete"))}})
    # F10: Single-observation influence bound.
    prev, _ = trend([(7, 9.0), (4, 9.0), (1, 9.0)])
    after, _ = trend([(8, 9.0), (5, 9.0), (2, 9.0), (0, 0.0)])
    out["cases"].append({"id": "F10-single-miss-influence", "description": "Three 9.0 days then one 0.0 day",
                         "expected": {"before": r(prev), "after": r(after), "drop": r(prev - after)}})
    return out


if __name__ == "__main__":
    json.dump(fixtures(), sys.stdout, indent=2)
    sys.stdout.write("\n")
