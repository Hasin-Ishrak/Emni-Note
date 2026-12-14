import { describe, expect, it } from 'vitest';
import { dayWindow, fillDailySeries, localDateKey, safeTimeZone } from './daily-series';

describe('safeTimeZone', () => {
  it('keeps known zones and falls back to UTC', () => {
    expect(safeTimeZone('Asia/Dhaka')).toBe('Asia/Dhaka');
    expect(safeTimeZone('Not/AZone')).toBe('UTC');
    expect(safeTimeZone('')).toBe('UTC');
    expect(safeTimeZone(null)).toBe('UTC');
  });
});

describe('localDateKey', () => {
  it('reads the calendar date in the given zone', () => {
    const at = new Date('2026-12-14T20:30:00Z');
    expect(localDateKey(at, 'UTC')).toBe('2026-12-14');
    // Dhaka is UTC+6: already the next day.
    expect(localDateKey(at, 'Asia/Dhaka')).toBe('2026-12-15');
    // Los Angeles is behind UTC: still the same day.
    expect(localDateKey(new Date('2026-12-15T03:00:00Z'), 'America/Los_Angeles')).toBe('2026-12-14');
  });
});

describe('dayWindow', () => {
  it('lists the last days ending today, oldest first', () => {
    expect(dayWindow('2026-12-14', 3)).toEqual(['2026-12-12', '2026-12-13', '2026-12-14']);
  });

  it('crosses month, year and leap day boundaries', () => {
    expect(dayWindow('2027-01-02', 4)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(dayWindow('2028-03-01', 2)).toEqual(['2028-02-29', '2028-03-01']);
  });

  it('always returns at least today and refuses bad keys', () => {
    expect(dayWindow('2026-12-14', 0)).toEqual(['2026-12-14']);
    expect(dayWindow('2026-12-14', 14)).toHaveLength(14);
    expect(() => dayWindow('14/12/2026', 3)).toThrow();
  });
});

describe('fillDailySeries', () => {
  const window = dayWindow('2026-12-14', 4);

  it('fills the days without rows with zero', () => {
    expect(fillDailySeries(window, [{ date: '2026-12-12', count: 2 }])).toEqual([
      { date: '2026-12-11', count: 0 },
      { date: '2026-12-12', count: 2 },
      { date: '2026-12-13', count: 0 },
      { date: '2026-12-14', count: 0 },
    ]);
  });

  it('accepts string counts and Date keys, sums repeats and drops days outside the window', () => {
    const series = fillDailySeries(window, [
      { date: '2026-12-14', count: '3' },
      { date: '2026-12-14', count: 1 },
      { date: new Date('2026-12-11T00:00:00Z'), count: 5 },
      { date: '2026-12-01', count: 9 },
      { date: '2026-12-13', count: null },
    ]);
    expect(series.map((day) => day.count)).toEqual([5, 0, 0, 4]);
    expect(series.map((day) => day.date)).toEqual(window);
  });
});
