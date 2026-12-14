import type { NoteLockReason, NoteStatus } from '@emni/shared';

/** The fields of a note that decide what its writer may do with it. */
export interface NoteActionInput {
  status: NoteStatus;
  /** Server decided: may the writer change title, text and kind right now. */
  editable: boolean;
  lockReason: NoteLockReason | null;
  /** Set while a moderator has the note open for review. */
  reviewStartedAt: string | null;
  hiddenAt: string | null;
}

/**
 * Which actions a writer sees on one of their notes. "Offered" actions may
 * still be disabled while the account is read only (`readOnly`); those show
 * with the reason instead of disappearing, so nothing seems to vanish.
 */
export interface NoteActions {
  /** Edit is shown only for a note the writer can change now. */
  edit: boolean;
  /** Pending review and nobody has opened it: Edit plus the polish hint. */
  polish: boolean;
  /** A moderator has it open right now. */
  inReview: boolean;
  /** The live page can be opened. */
  openLive: boolean;
  /** Add to the waiting room is offered (drafts and notes that did not send). */
  queue: boolean;
  /** Start a new draft from this is offered (reviewed and live notes). */
  duplicate: boolean;
  /** Delete is offered (anything not being sent this very moment). */
  delete: boolean;
  /** Preview is always there: reading never needs permission. */
  preview: true;
  /** The account can only read: every write above shows disabled with the reason. */
  readOnly: boolean;
  /** Why the note cannot be changed, for the lock chip. Null when it can. */
  lock: NoteLockReason | null;
}

/**
 * Mirrors the server's lock rules (editable only as a draft, after a failed
 * send, or waiting for review before a moderator opens it) and adds what the
 * writer can still do once it is locked: read it, delete it, or start over.
 */
export function noteActions(
  note: NoteActionInput,
  options: { banned?: boolean } = {},
): NoteActions {
  const readOnly = Boolean(options.banned) || note.lockReason === 'BANNED';
  const inReview =
    note.status === 'PENDING_REVIEW' &&
    !note.hiddenAt &&
    (Boolean(note.reviewStartedAt) || note.lockReason === 'IN_REVIEW');
  const edit = note.editable && !readOnly && !inReview;
  const live = note.status === 'PUBLISHED' && !note.hiddenAt;
  const lock: NoteLockReason | null = edit
    ? null
    : readOnly
      ? 'BANNED'
      : (note.lockReason ?? (inReview ? 'IN_REVIEW' : null));

  return {
    edit,
    polish: edit && note.status === 'PENDING_REVIEW',
    inReview,
    openLive: live,
    queue: (note.status === 'DRAFT' || note.status === 'FAILED') && !note.hiddenAt,
    duplicate:
      note.lockReason === 'REVIEWED' ||
      note.lockReason === 'PUBLISHED' ||
      note.status === 'REJECTED' ||
      live,
    delete: note.status !== 'PUBLISHING',
    preview: true,
    readOnly,
    lock,
  };
}
