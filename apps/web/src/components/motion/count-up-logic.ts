/**
 * Pure helpers behind <CountUp />. Kept free of React and the DOM so they can
 * be unit tested.
 */

/** Shortest and longest count, in seconds. */
export const COUNT_MIN_SECONDS = 0.8;
export const COUNT_MAX_SECONDS = 1.2;

/**
 * Where a count starts.
 *
 * - First reveal: counts up from 1, so "12" reads as 1, 2, 3 … 12. A final
 *   value of 0 or 1 (or anything at or below 1) has nothing to count and is
 *   shown as it is.
 * - Later changes: count on from the number on screen now.
 */
export function countStart(target: number, shown: number | null, firstReveal: boolean): number {
  if (!Number.isFinite(target)) return 0;
  if (firstReveal || shown === null || !Number.isFinite(shown)) {
    return target > 1 ? 1 : target;
  }
  return shown;
}

/** Ease out cubic: fast at first, settling softly on the final number. */
export function easeOutCubic(progress: number): number {
  const t = Math.min(Math.max(progress, 0), 1);
  return 1 - (1 - t) ** 3;
}

/** The value at `progress` (0 to 1) of a count from `from` to `to`. */
export function countAt(from: number, to: number, progress: number): number {
  if (progress >= 1) return to;
  if (progress <= 0) return from;
  return from + (to - from) * easeOutCubic(progress);
}

/**
 * Seconds for a count. Small hops are quick, big ones take a little longer,
 * always within 0.8 to 1.2 seconds. An explicit duration wins.
 */
export function countDuration(from: number, to: number, explicit?: number): number {
  if (explicit !== undefined && Number.isFinite(explicit) && explicit >= 0) return explicit;
  const distance = Math.abs(to - from);
  if (distance === 0) return 0;
  const scaled = COUNT_MIN_SECONDS + Math.log10(distance + 1) * 0.15;
  return Math.min(COUNT_MAX_SECONDS, Math.max(COUNT_MIN_SECONDS, scaled));
}

/** Whole numbers stay whole while they count. */
export function roundForDisplay(value: number, target: number): number {
  return Number.isInteger(target) ? Math.round(value) : value;
}
