import { describe, expect, it } from 'vitest';
import {
  COUNT_MAX_SECONDS,
  COUNT_MIN_SECONDS,
  countAt,
  countDuration,
  countStart,
  easeOutCubic,
  roundForDisplay,
} from './count-up-logic';

describe('countStart', () => {
  it('starts the first reveal at 1', () => {
    expect(countStart(42, null, true)).toBe(1);
    expect(countStart(2, 0, true)).toBe(1);
  });

  it('shows 0 and 1 as they are on the first reveal', () => {
    expect(countStart(0, null, true)).toBe(0);
    expect(countStart(1, null, true)).toBe(1);
    expect(countStart(0.5, null, true)).toBe(0.5);
  });

  it('counts on from the shown value after the first reveal', () => {
    expect(countStart(20, 12, false)).toBe(12);
    expect(countStart(3, 12, false)).toBe(12);
  });

  it('treats a missing shown value as a first reveal', () => {
    expect(countStart(9, null, false)).toBe(1);
  });

  it('falls back to 0 for values that are not numbers', () => {
    expect(countStart(Number.NaN, null, true)).toBe(0);
    expect(countStart(Number.POSITIVE_INFINITY, 4, false)).toBe(0);
  });
});

describe('easeOutCubic', () => {
  it('runs from 0 to 1 and clamps', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });

  it('moves fast at first', () => {
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });
});

describe('countAt', () => {
  it('lands exactly on the ends', () => {
    expect(countAt(1, 50, 0)).toBe(1);
    expect(countAt(1, 50, 1)).toBe(50);
  });

  it('counts down as well as up', () => {
    const value = countAt(10, 4, 0.5);
    expect(value).toBeLessThan(10);
    expect(value).toBeGreaterThan(4);
  });
});

describe('countDuration', () => {
  it('keeps counts between 0.8 and 1.2 seconds', () => {
    expect(countDuration(1, 2)).toBeGreaterThanOrEqual(COUNT_MIN_SECONDS);
    expect(countDuration(1, 1_000_000)).toBeLessThanOrEqual(COUNT_MAX_SECONDS);
  });

  it('takes no time when nothing changes', () => {
    expect(countDuration(5, 5)).toBe(0);
  });

  it('honours an explicit duration', () => {
    expect(countDuration(1, 100, 0.4)).toBe(0.4);
  });
});

describe('roundForDisplay', () => {
  it('keeps whole numbers whole', () => {
    expect(roundForDisplay(3.6, 10)).toBe(4);
    expect(roundForDisplay(3.6, 10.5)).toBe(3.6);
  });
});
