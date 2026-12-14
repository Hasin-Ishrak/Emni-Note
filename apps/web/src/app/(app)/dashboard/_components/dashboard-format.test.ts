import { describe, expect, it } from 'vitest';
import {
  alignDaily,
  deskSummary,
  engagementOf,
  firstName,
  formatDayLong,
  formatDayShort,
  formatToday,
  greetingFor,
  parseDay,
  sumDaily,
  waitingAge,
} from './dashboard-format';

const NO_RAW_SYMBOLS = /[_‐-―-]/;

describe('greetingFor', () => {
  it('follows the hour', () => {
    expect(greetingFor(8)).toBe('Good morning');
    expect(greetingFor(13)).toBe('Good afternoon');
    expect(greetingFor(19)).toBe('Good evening');
    expect(greetingFor(2)).toBe('Hello');
  });
});

describe('firstName', () => {
  it('takes the first word', () => {
    expect(firstName('  Hasin Ishrak ')).toBe('Hasin');
    expect(firstName('')).toBe('');
    expect(firstName(null)).toBe('');
  });
});

describe('days', () => {
  it('parses YYYY-MM-DD as a local day', () => {
    const date = parseDay('2026-12-11');
    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(11);
    expect(date?.getDate()).toBe(11);
    expect(parseDay('11/12/2026')).toBeNull();
  });

  it('formats short and long labels without dashes', () => {
    expect(formatDayShort('2026-12-11')).toBe('11 Dec');
    expect(formatDayLong('2026-12-11')).toMatch(/Fri,? 11 Dec/);
    expect(formatToday(new Date(2026, 11, 14))).toMatch(/Monday,? 14 Dec 2026/);
    expect(formatDayShort('2026-12-11')).not.toMatch(NO_RAW_SYMBOLS);
  });

  it('keeps unknown text as it is', () => {
    expect(formatDayShort('soon')).toBe('soon');
  });
});

describe('waitingAge', () => {
  const now = new Date('2026-12-14T12:00:00Z').getTime();

  it('reads in minutes, hours and days', () => {
    expect(waitingAge('2026-12-14T11:59:40Z', now)).toBe('under a minute');
    expect(waitingAge('2026-12-14T11:48:00Z', now)).toBe('12 min');
    expect(waitingAge('2026-12-14T09:00:00Z', now)).toBe('3 h');
    expect(waitingAge('2026-12-13T09:00:00Z', now)).toBe('1 day');
    expect(waitingAge('2026-12-10T09:00:00Z', now)).toBe('4 days');
  });

  it('is null without a start', () => {
    expect(waitingAge(null, now)).toBeNull();
    expect(waitingAge('not a date', now)).toBeNull();
  });
});

describe('deskSummary', () => {
  it('lists what is there with numerals', () => {
    expect(deskSummary({ live: 3, review: 1, waiting: 0, drafts: 2, failed: 0 })).toBe(
      'Right now you have 3 notes live, 1 with a reviewer and 2 drafts.',
    );
  });

  it('gives the first part its noun', () => {
    expect(deskSummary({ live: 0, review: 1, waiting: 2, drafts: 0, failed: 0 })).toBe(
      'Right now you have 1 note with a reviewer and 2 in the waiting room.',
    );
  });

  it('handles a single part and an empty desk', () => {
    expect(deskSummary({ live: 0, review: 0, waiting: 0, drafts: 1, failed: 0 })).toBe(
      'Right now you have 1 draft.',
    );
    expect(deskSummary({ live: 0, review: 0, waiting: 0, drafts: 0, failed: 0 })).toMatch(
      /clear/,
    );
  });

  it('never uses dashes or underscores', () => {
    const text = deskSummary({ live: 2, review: 2, waiting: 2, drafts: 2, failed: 2 });
    expect(text).not.toMatch(NO_RAW_SYMBOLS);
  });
});

describe('series helpers', () => {
  it('lines up days and fills gaps with 0', () => {
    const result = alignDaily(
      [
        { date: '2026-12-01', count: 2 },
        { date: '2026-12-02', count: 1 },
      ],
      [{ date: '2026-12-02', count: 4 }],
    );
    expect(result.labels).toEqual(['2026-12-01', '2026-12-02']);
    expect(result.values).toEqual([
      [2, 1],
      [0, 4],
    ]);
  });

  it('sums a series', () => {
    expect(sumDaily([{ date: '2026-12-01', count: 2 }, { date: '2026-12-02', count: 3 }])).toBe(5);
  });

  it('adds up engagement', () => {
    expect(engagementOf({ likeCount: 2, commentCount: 3, shareCount: 1 })).toBe(6);
  });
});
