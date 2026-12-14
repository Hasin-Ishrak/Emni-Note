import type { DailyCountDto } from '@emni/shared';

const DAY_MS = 86_400_000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** The zone if Intl (and so Postgres, which uses the same IANA names) knows it, else UTC. */
export function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(0);
    return timeZone;
  } catch {
    return 'UTC';
  }
}

/** Calendar date (YYYY-MM-DD) of an instant in a timezone. */
export function localDateKey(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The last `days` calendar dates ending with `todayKey`, oldest first. */
export function dayWindow(todayKey: string, days: number): string[] {
  if (!DATE_KEY.test(todayKey)) throw new Error(`Not a date key: ${todayKey}`);
  const count = Math.max(1, Math.floor(days));
  const today = Date.parse(`${todayKey}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(today - (count - 1 - index) * DAY_MS).toISOString().slice(0, 10),
  );
}

/**
 * One entry per day of the window, oldest first, zero where the query returned no row.
 * Rows outside the window are dropped; counts may arrive as strings (bigint) and are
 * summed if a day shows up twice.
 */
export function fillDailySeries(
  window: readonly string[],
  rows: ReadonlyArray<{ date: string | Date; count: number | string | null }>,
): DailyCountDto[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10);
    const value = Number(row.count ?? 0);
    counts.set(key, (counts.get(key) ?? 0) + (Number.isFinite(value) ? value : 0));
  }
  return window.map((date) => ({ date, count: counts.get(date) ?? 0 }));
}
