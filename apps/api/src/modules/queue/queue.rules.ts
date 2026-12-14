import type { NoteStatus } from '@emni/shared';

/**
 * Notes that may join the waiting room: drafts and failed sends. A declined note is
 * locked as it was reviewed, so it cannot be sent again unchanged; the writer starts a
 * new draft from it instead.
 */
export const QUEUEABLE_STATUSES: readonly NoteStatus[] = ['DRAFT', 'FAILED'];

export function canJoinQueue(status: NoteStatus): boolean {
  return QUEUEABLE_STATUSES.includes(status);
}
