import { describe, expect, it } from 'vitest';
import { announcedNoteIds, filterVisibleAnnouncements, type LoggedAnnouncement } from './public-log';

function event(id: string, noteIds: string[], count = noteIds.length): LoggedAnnouncement {
  return {
    id,
    type: 'notes.announced',
    count,
    at: '2026-12-11T10:00:00Z',
    notes: noteIds.map((noteId) => ({ id: noteId, title: `T ${noteId}`, authorName: 'A' })),
  };
}

describe('filterVisibleAnnouncements', () => {
  it('drops hidden notes, empty events, and lowers the count', () => {
    const events = [event('e1', ['n1', 'n2'], 7), event('e2', ['n3']), event('e3', ['n4'])];
    const kept = filterVisibleAnnouncements(events, new Set(['n1', 'n4']));
    expect(kept.map((item) => item.id)).toEqual(['e1', 'e3']);
    expect(kept[0]?.notes.map((ref) => ref.id)).toEqual(['n1']);
    expect(kept[0]?.count).toBe(6);
    expect(kept[1]?.count).toBe(1);
  });

  it('collects the note ids to check', () => {
    const a = '11111111-1111-4111-8111-111111111111';
    const b = '22222222-2222-4222-8222-222222222222';
    expect(announcedNoteIds([event('e1', [a, b, 'junk']), event('e2', [b])]).sort()).toEqual([a, b]);
  });
});
