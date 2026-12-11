import type { NotesAnnouncedEvent } from '@emni/shared';

export type LoggedAnnouncement = NotesAnnouncedEvent & { id: string };

/**
 * Drops note refs that are no longer public (hidden, unpublished or deleted since the
 * announcement) and events with no refs left. `count` loses one per dropped ref, but
 * never falls below the refs still shown.
 */
export function filterVisibleAnnouncements(
  events: LoggedAnnouncement[],
  visibleIds: ReadonlySet<string>,
): LoggedAnnouncement[] {
  const kept: LoggedAnnouncement[] = [];
  for (const event of events) {
    const refs = Array.isArray(event.notes) ? event.notes : [];
    const notes = refs.filter((ref) => visibleIds.has(ref.id));
    if (notes.length === 0) continue;
    const removed = refs.length - notes.length;
    const count = typeof event.count === 'number' ? event.count : refs.length;
    kept.push({ ...event, notes, count: Math.max(notes.length, count - removed) });
  }
  return kept;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every note id (uuid) an announcement list refers to. */
export function announcedNoteIds(events: LoggedAnnouncement[]): string[] {
  const ids = new Set<string>();
  for (const event of events) {
    for (const ref of Array.isArray(event.notes) ? event.notes : []) {
      if (typeof ref?.id === 'string' && UUID_PATTERN.test(ref.id)) ids.add(ref.id);
    }
  }
  return [...ids];
}
