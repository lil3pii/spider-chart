// Pure helpers for the radar shape morph (Phase 8, D-11 follow-up). The chart interpolates between
// the previous real score values and the next real score values with requestAnimationFrame, so the
// animation always connects two actual database states. No animation library: the geometry stays a
// pure function and is rebuilt for every frame.
export const MORPH_MS = 450;

/** t in [0,1] → eased progress. */
export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

/**
 * Morph only between two states of the same axes (same length). Any index where one side has no
 * data jumps immediately: a hollow "no data" marker sits on the rim, not at a value, so a numeric
 * fly-in from zero would misrepresent it.
 */
export function interpolateValues(from: (number | null)[], to: (number | null)[], t: number): (number | null)[] {
  if (from.length !== to.length) return to;
  const e = easeOutCubic(t);
  return to.map((target, index) => {
    const start = from[index] ?? null;
    if (start === null || target === null || start === target) return target;
    return start + (target - start) * e;
  });
}

/** A shape morph needs the same axes, in the same order, with at least one value change. */
export function canMorph(fromIds: string[], toIds: string[], from: (number | null)[], to: (number | null)[]): boolean {
  if (fromIds.length !== toIds.length || fromIds.some((id, index) => id !== toIds[index])) return false;
  if (from.length !== to.length) return false;
  return from.some((value, index) => value !== to[index]);
}
