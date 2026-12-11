import { describe, expect, it } from 'vitest';
import {
  buildPageInfo,
  buildPageNumberInfo,
  decodeCursor,
  encodeCursor,
  pageOffset,
  pageQuerySchema,
  parseSort,
} from './pagination';

describe('cursor pagination', () => {
  it('round-trips a timestamp and id', () => {
    const at = new Date('2026-12-11T10:00:00.000Z');
    const cursor = encodeCursor([at, 'note-123']);
    expect(cursor).not.toContain('=');
    expect(decodeCursor(cursor)).toEqual([at.toISOString(), 'note-123']);
  });

  it('treats malformed cursors as absent', () => {
    expect(decodeCursor('not-base64')).toBeNull();
    expect(decodeCursor(Buffer.from('{"a":1}').toString('base64url'))).toBeNull();
    expect(decodeCursor(undefined)).toBeNull();
  });

  it('reports a next cursor only when the lookahead row exists', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const page = buildPageInfo(rows, 2, (row: { id: string }) => encodeCursor([row.id]));
    expect(page.hasExtra).toBe(true);
    expect(page.pageInfo.hasNext).toBe(true);
    expect(page.pageInfo.nextCursor).toBe(encodeCursor(['b']));
    expect(page.pageInfo.limit).toBe(2);

    const lastPage = buildPageInfo(rows.slice(0, 2), 2, (row: { id: string }) =>
      encodeCursor([row.id]),
    );
    expect(lastPage.hasExtra).toBe(false);
    expect(lastPage.pageInfo.nextCursor).toBeNull();
  });
});

describe('page pagination', () => {
  it('applies defaults and coerces query strings', () => {
    expect(pageQuerySchema.parse({})).toEqual({ page: 1, perPage: 20 });
    expect(pageQuerySchema.parse({ page: '3', perPage: '50', sort: 'name.asc' })).toMatchObject({
      page: 3,
      perPage: 50,
      sort: 'name.asc',
    });
    expect(pageQuerySchema.safeParse({ perPage: '500' }).success).toBe(false);
    expect(pageQuerySchema.safeParse({ sort: 'name;drop' }).success).toBe(false);
  });

  it('accepts only allowed sort fields', () => {
    const fallback = { field: 'createdAt', direction: 'desc' } as const;
    expect(parseSort('name.asc', ['name', 'createdAt'], fallback)).toEqual({
      field: 'name',
      direction: 'asc',
    });
    expect(parseSort('password.asc', ['name', 'createdAt'], fallback)).toEqual(fallback);
    expect(parseSort(undefined, ['name'], fallback)).toEqual(fallback);
  });

  it('computes offsets and page counts', () => {
    expect(pageOffset(1, 20)).toBe(0);
    expect(pageOffset(3, 20)).toBe(40);
    expect(buildPageNumberInfo(1, 20, 0)).toEqual({ page: 1, perPage: 20, total: 0, pageCount: 0 });
    expect(buildPageNumberInfo(2, 20, 41).pageCount).toBe(3);
  });
});
