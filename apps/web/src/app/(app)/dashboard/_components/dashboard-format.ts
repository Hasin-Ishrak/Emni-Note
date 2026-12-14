/**
 * Pure helpers for the dashboard: greetings, dates, ages, the desk summary
 * sentence and chart series. Relative imports on purpose: vitest has no @
 * alias here.
 */
import type { DailyCountDto } from '@emni/shared';

const LOCALE = 'en-GB';
const numberFormat = new Intl.NumberFormat(LOCALE);
const dayShort = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
const dayLong = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const todayLong = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "Good morning" from the local hour. */
export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 22) return 'Good evening';
  return 'Hello';
}

/** The first word of a name, for a warm greeting. Empty names stay empty. */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

/** A YYYY-MM-DD day as local midnight. Null when it is not a valid day. */
export function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "12 Dec". Falls back to the raw text for anything that is not a day. */
export function formatDayShort(value: string): string {
  const date = parseDay(value);
  return date ? dayShort.format(date) : value;
}

/** "Sat 12 Dec". */
export function formatDayLong(value: string): string {
  const date = parseDay(value);
  return date ? dayLong.format(date) : value;
}

/** "Monday 14 Dec 2026". */
export function formatToday(date: Date): string {
  return todayLong.format(date);
}

/**
 * How long something has waited, short: "12 min", "3 h", "2 days".
 * Null when there is no start time.
 */
export function waitingAge(since: string | null | undefined, now: number): string | null {
  if (!since) return null;
  const start = new Date(since).getTime();
  if (Number.isNaN(start)) return null;
  const minutes = Math.max(0, Math.floor((now - start) / 60_000));
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

export interface DeskCounts {
  live: number;
  review: number;
  waiting: number;
  drafts: number;
  failed: number;
}

/**
 * One calm sentence about where the writing stands:
 * "Right now you have 3 notes live, 1 with a reviewer and 2 drafts."
 */
export function deskSummary(counts: DeskCounts): string {
  const n = (value: number) => numberFormat.format(value);
  const parts: { value: number; first: string; next: string }[] = [
    {
      value: counts.live,
      first: `${n(counts.live)} ${counts.live === 1 ? 'note' : 'notes'} live`,
      next: `${n(counts.live)} live`,
    },
    {
      value: counts.review,
      first: `${n(counts.review)} ${counts.review === 1 ? 'note' : 'notes'} with a reviewer`,
      next: `${n(counts.review)} with a reviewer`,
    },
    {
      value: counts.waiting,
      first: `${n(counts.waiting)} ${counts.waiting === 1 ? 'note' : 'notes'} in the waiting room`,
      next: `${n(counts.waiting)} in the waiting room`,
    },
    {
      value: counts.drafts,
      first: `${n(counts.drafts)} ${counts.drafts === 1 ? 'draft' : 'drafts'}`,
      next: `${n(counts.drafts)} ${counts.drafts === 1 ? 'draft' : 'drafts'}`,
    },
    {
      value: counts.failed,
      first: `${n(counts.failed)} ${counts.failed === 1 ? 'note' : 'notes'} that did not send`,
      next: `${n(counts.failed)} that did not send`,
    },
  ];
  const present = parts.filter((part) => part.value > 0);
  if (present.length === 0) return 'Your desk is clear. A good moment to start something new.';
  const words = present.map((part, index) => (index === 0 ? part.first : part.next));
  const list =
    words.length === 1
      ? words[0]
      : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
  return `Right now you have ${list}.`;
}

/** Likes, comments and shares together. */
export function engagementOf(note: {
  likeCount: number;
  commentCount: number;
  shareCount: number;
}): number {
  return note.likeCount + note.commentCount + note.shareCount;
}

/**
 * Lines up daily series on one set of days, oldest first. A day missing from
 * a series counts as 0.
 */
export function alignDaily(
  ...series: readonly (readonly DailyCountDto[])[]
): { labels: string[]; values: number[][] } {
  const days = new Set<string>();
  for (const entries of series) for (const entry of entries) days.add(entry.date);
  const labels = [...days].sort();
  const values = series.map((entries) => {
    const byDay = new Map(entries.map((entry) => [entry.date, entry.count]));
    return labels.map((day) => byDay.get(day) ?? 0);
  });
  return { labels, values };
}

/** Sum of a daily series. */
export function sumDaily(entries: readonly DailyCountDto[]): number {
  return entries.reduce((sum, entry) => sum + entry.count, 0);
}
