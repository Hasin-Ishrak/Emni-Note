import { z } from 'zod';

/** Cursor page info, used by the public feed and other infinite lists. */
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

/* -------------------------------------------------------------------------- */
/* Page based pagination (admin and moderation tables, tablecn style)          */
/* -------------------------------------------------------------------------- */

export const PAGE_DEFAULT_SIZE = 20;
export const PAGE_MAX_SIZE = 100;

/** Page info for page based tables: `?page=1&perPage=20` returns this alongside `data`. */
export interface PageNumberInfo {
  page: number;
  perPage: number;
  total: number;
  pageCount: number;
}

export interface PagedResult<T> {
  items: T[];
  pageInfo: PageNumberInfo;
}

export type SortDirection = 'asc' | 'desc';

export interface SortSpec<F extends string = string> {
  field: F;
  direction: SortDirection;
}

/**
 * Shared query fields for page based tables. `sort` is `field.asc` or `field.desc`;
 * each endpoint checks the field against its own allow list with `parseSort`.
 */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  perPage: z.coerce.number().int().min(1).max(PAGE_MAX_SIZE).default(PAGE_DEFAULT_SIZE),
  sort: z
    .string()
    .trim()
    .regex(/^[A-Za-z]+\.(asc|desc)$/, 'Sort must look like field.asc or field.desc')
    .optional(),
  q: z.string().trim().max(120).optional(),
});

export type PageQuery = z.infer<typeof pageQuerySchema>;

/** Reads `field.dir`, falling back when the field is not in the allow list. */
export function parseSort<F extends string>(
  sort: string | undefined,
  allowed: readonly F[],
  fallback: SortSpec<F>,
): SortSpec<F> {
  if (!sort) return fallback;
  const [field, direction] = sort.split('.');
  if (!field || (direction !== 'asc' && direction !== 'desc')) return fallback;
  if (!(allowed as readonly string[]).includes(field)) return fallback;
  return { field: field as F, direction };
}

export function pageOffset(page: number, perPage: number): number {
  return (Math.max(1, page) - 1) * perPage;
}

export function buildPageNumberInfo(page: number, perPage: number, total: number): PageNumberInfo {
  return {
    page,
    perPage,
    total,
    pageCount: total === 0 ? 0 : Math.ceil(total / perPage),
  };
}
