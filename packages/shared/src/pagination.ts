export interface PageInfo {
  nextCursor: string | null;
  prevCursor: string | null;
  hasNext: boolean;
  limit: number;
}

export interface Paginated<T> {
  items: T[];
  pageInfo: PageInfo;
}

type CursorPart = string | number | Date | null;

function partToString(part: CursorPart): string {
  if (part instanceof Date) return part.toISOString();
  if (part === null) return '';
  return String(part);
}

export function encodeCursor(parts: CursorPart[]): string {
  return Buffer.from(JSON.stringify(parts.map(partToString)), 'utf8').toString('base64url');
}

export function decodeCursor(cursor?: string | null): string[] | null {
  if (!cursor) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.some((value) => typeof value !== 'string')) return null;
    return parsed as string[];
  } catch {
    return null;
  }
}

export function buildPageInfo(
  rows: unknown[],
  limit: number,
  cursorOf: (row: never) => string,
): { pageInfo: PageInfo; hasExtra: boolean } {
  const hasExtra = rows.length > limit;
  const visible = hasExtra ? rows.slice(0, limit) : rows;
  const last = visible.at(-1);
  return {
    hasExtra,
    pageInfo: {
      nextCursor: hasExtra && last ? cursorOf(last as never) : null,
      prevCursor: null,
      hasNext: hasExtra,
      limit,
    },
  };
}
