import { ANNOUNCE_MAX_NOTES, type AnnouncedNoteRef, type NotesAnnouncedEvent } from '@emni/shared';

/** Builds the single `notes.announced` event for one cron run: newest first, at most 5 listed. */
export function buildAnnouncement(
  rows: Array<AnnouncedNoteRef & { publishedAt: Date | null }>,
  at: Date,
): NotesAnnouncedEvent | null {
  if (rows.length === 0) return null;
  const notes = [...rows]
    .sort((left, right) => (right.publishedAt?.getTime() ?? 0) - (left.publishedAt?.getTime() ?? 0))
    .slice(0, ANNOUNCE_MAX_NOTES)
    .map(({ id, title, authorName }) => ({ id, title, authorName }));
  return { type: 'notes.announced', count: rows.length, notes, at: at.toISOString() };
}
