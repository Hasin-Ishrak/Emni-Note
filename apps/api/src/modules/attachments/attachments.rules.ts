import { canModerate, type NoteStatus, type UserRole } from '@emni/shared';
import { MEDIA_TMP_FOLDER } from '../media/media-rules';

/**
 * Notes whose images can still change: drafts and failed sends. A note waiting for
 * review keeps the images it was sent with, and a declined note stays as it was reviewed.
 */
export const EDITABLE_STATUSES: readonly NoteStatus[] = ['DRAFT', 'FAILED'];

/** Whether the writer may add an image to a note in this status. */
export function canChangeImages(status: NoteStatus): boolean {
  return EDITABLE_STATUSES.includes(status);
}

/**
 * True when the asset storage returned is the exact emni/tmp asset the writer named.
 * Anything else (a different id, an id outside emni/tmp, dot segments) is refused so
 * a writer cannot claim, move or delete another asset.
 */
export function isClaimableTmpAsset(requestedId: string, assetId: string): boolean {
  if (assetId !== requestedId) return false;
  if (!requestedId.startsWith(`${MEDIA_TMP_FOLDER}/`)) return false;
  return requestedId.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

export type AttachmentRemovalVerdict = 'OK' | 'NOTE_NOT_OWNED' | 'INVALID_TRANSITION';

/**
 * Who may remove an image. Moderators and admins may act on any note; writers only on
 * their own notes while those can still be edited, so images of a reviewed post cannot
 * be swapped after approval. Nobody removes an image while the note is sending.
 */
export function attachmentRemovalVerdict(
  user: { id: string; role: UserRole },
  note: { authorId: string; status: NoteStatus },
): AttachmentRemovalVerdict {
  const moderator = canModerate(user.role);
  if (note.authorId !== user.id && !moderator) return 'NOTE_NOT_OWNED';
  if (note.status === 'PUBLISHING') return 'INVALID_TRANSITION';
  if (!moderator && !EDITABLE_STATUSES.includes(note.status)) return 'INVALID_TRANSITION';
  return 'OK';
}
