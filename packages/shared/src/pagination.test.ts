import { describe, expect, it } from 'vitest';
import { buildPageInfo, decodeCursor, encodeCursor } from './pagination';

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
