import { REVIEW_CLAIM_TTL_MS, type ErrorCode, type NoteLockReason, type NoteStatus } from '@emni/shared';

/** Statuses the writer may edit (title, text, kind). PENDING_REVIEW only without an active claim. */
export const EDITABLE_NOTE_STATUSES: readonly NoteStatus[] = ['DRAFT', 'FAILED', 'PENDING_REVIEW'];

export interface LockableNote {
  status: NoteStatus;
  hiddenAt: Date | null;
  reviewStartedAt: Date | null;
}

export interface NoteLock {
  editable: boolean;
  lockReason: NoteLockReason | null;
  /** ISO time the active review claim started; null when there is no active claim. */
  reviewStartedAt: string | null;
}

/**
 * True while a moderator's review claim still holds: started within the claim TTL.
 * A start time in the future (clock skew) counts as active.
 */
export function isClaimActive(reviewStartedAt: Date | null, now: Date): boolean {
  if (!reviewStartedAt) return false;
  return now.getTime() - reviewStartedAt.getTime() < REVIEW_CLAIM_TTL_MS;
}

/** When an active claim lapses on its own. */
export function claimExpiresAt(reviewStartedAt: Date): Date {
  return new Date(reviewStartedAt.getTime() + REVIEW_CLAIM_TTL_MS);
}

/**
 * Whether the writer may change a note right now, and why not. Checked in this order:
 * banned writer, hidden, DRAFT/FAILED (editable), QUEUED, PUBLISHING, PENDING_REVIEW
 * (locked only while a moderator holds an active claim), PUBLISHED, REJECTED.
 */
export function noteLock(note: LockableNote, context: { authorBanned: boolean; now: Date }): NoteLock {
  const claimActive = note.status === 'PENDING_REVIEW' && isClaimActive(note.reviewStartedAt, context.now);
  const reviewStartedAt = claimActive && note.reviewStartedAt ? note.reviewStartedAt.toISOString() : null;
  const locked = (lockReason: NoteLockReason): NoteLock => ({ editable: false, lockReason, reviewStartedAt });
  const open: NoteLock = { editable: true, lockReason: null, reviewStartedAt };

  if (context.authorBanned) return locked('BANNED');
  if (note.hiddenAt) return locked('HIDDEN');
  switch (note.status) {
    case 'DRAFT':
    case 'FAILED':
      return open;
    case 'QUEUED':
      return locked('QUEUED');
    case 'PUBLISHING':
      return locked('PUBLISHING');
    case 'PENDING_REVIEW':
      return claimActive ? locked('IN_REVIEW') : open;
    case 'PUBLISHED':
      return locked('PUBLISHED');
    case 'REJECTED':
      return locked('REVIEWED');
  }
}

/**
 * The error a refused edit answers with:
 * - IN_REVIEW: NOTE_IN_REVIEW (a moderator has it open)
 * - PUBLISHED, REVIEWED, HIDDEN: NOTE_LOCKED (past review or live)
 * - QUEUED, PUBLISHING: INVALID_TRANSITION (take it out of the waiting room first)
 * - BANNED: USER_BANNED
 */
export function editRefusalCode(reason: NoteLockReason): ErrorCode {
  switch (reason) {
    case 'IN_REVIEW':
      return 'NOTE_IN_REVIEW';
    case 'PUBLISHED':
    case 'REVIEWED':
    case 'HIDDEN':
      return 'NOTE_LOCKED';
    case 'BANNED':
      return 'USER_BANNED';
    case 'QUEUED':
    case 'PUBLISHING':
      return 'INVALID_TRANSITION';
  }
}
