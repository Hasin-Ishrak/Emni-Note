import { describe, expect, it } from 'vitest';
import { buildAnnouncement } from './announce.rules';

describe('buildAnnouncement', () => {
  const at = new Date('2026-12-11T10:00:00Z');

  it('announces nothing when nothing is new', () => {
    expect(buildAnnouncement([], at)).toBeNull();
  });

  it('counts every note but lists the five newest', () => {
    const rows = Array.from({ length: 7 }, (_, index) => ({
      id: `n${index}`,
      title: `Note ${index}`,
      authorName: 'Writer',
      publishedAt: new Date(at.getTime() - index * 60_000),
    }));
    const event = buildAnnouncement(rows.reverse(), at)!;
    expect(event.type).toBe('notes.announced');
    expect(event.count).toBe(7);
    expect(event.notes.map((note) => note.id)).toEqual(['n0', 'n1', 'n2', 'n3', 'n4']);
    expect(event.notes[0]).toEqual({ id: 'n0', title: 'Note 0', authorName: 'Writer' });
  });
});
