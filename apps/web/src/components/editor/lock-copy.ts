import type { NoteLockReason, NoteStatus } from '@emni/shared';

/**
 * Edit locks. The server decides with `editable` and `lockReason`; these
 * helpers turn that into a calm banner and the actions that fit.
 *
 * Copy rule: no underscores, hyphens or dashes in any sentence below.
 */

export interface LockState {
  locked: boolean;
  reason: NoteLockReason | null;
}

interface LockFacts {
  editable?: boolean | null;
  lockReason?: NoteLockReason | null;
  status: NoteStatus;
  hiddenAt?: string | null;
  reviewStartedAt?: string | null;
}

/** The lock a status implies, for payloads that do not carry a reason. */
export function reasonFromStatus(
  facts: Pick<LockFacts, 'status' | 'hiddenAt' | 'reviewStartedAt'>,
): NoteLockReason | null {
  if (facts.hiddenAt) return 'HIDDEN';
  switch (facts.status) {
    case 'QUEUED':
      return 'QUEUED';
    case 'PUBLISHING':
      return 'PUBLISHING';
    case 'PUBLISHED':
      return 'PUBLISHED';
    case 'REJECTED':
      return 'REVIEWED';
    case 'PENDING_REVIEW':
      return facts.reviewStartedAt ? 'IN_REVIEW' : null;
    default:
      return null;
  }
}

/** Whether the writer may change the note, trusting the server's flag first. */
export function resolveLock(note: LockFacts): LockState {
  if (note.editable === true) return { locked: false, reason: null };
  if (note.editable === false) {
    return { locked: true, reason: note.lockReason ?? reasonFromStatus(note) };
  }
  // An older payload without the flag: work it out from the status.
  const derived = reasonFromStatus(note);
  return { locked: derived !== null, reason: derived };
}

export type LockTone = 'info' | 'attention' | 'live' | 'quiet';

export interface LockCopy {
  title: string;
  body: string;
  tone: LockTone;
  /** Extra text to show under the body: the moderator's message or the hidden reason. */
  detail: 'review' | 'hidden' | null;
  actions: {
    queueLink: boolean;
    liveLink: boolean;
    duplicate: boolean;
    delete: boolean;
  };
}

const none = { queueLink: false, liveLink: false, duplicate: false, delete: false };

export function lockCopy(reason: NoteLockReason | null): LockCopy {
  switch (reason) {
    case 'QUEUED':
      return {
        title: 'In the waiting room',
        body: 'This note is waiting its turn. To change it, take it out of the waiting room first.',
        tone: 'info',
        detail: null,
        actions: { ...none, queueLink: true, delete: true },
      };
    case 'PUBLISHING':
      return {
        title: 'On its way out',
        body: 'This note is being sent right now, so it stays as it is for a moment.',
        tone: 'info',
        detail: null,
        actions: none,
      };
    case 'IN_REVIEW':
      return {
        title: 'Being reviewed now',
        body: 'A moderator is reading this note now. You can read it or delete it.',
        tone: 'attention',
        detail: null,
        actions: { ...none, delete: true },
      };
    case 'REVIEWED':
      return {
        title: 'Sent back by a moderator',
        body: 'Notes that were sent back stay as they are. Start a new draft from this one to try again.',
        tone: 'attention',
        detail: 'review',
        actions: { ...none, duplicate: true, delete: true },
      };
    case 'PUBLISHED':
      return {
        title: 'This note is live',
        body: 'Live notes stay as they are. To write a new version, start a new draft from this one.',
        tone: 'live',
        detail: null,
        actions: { ...none, liveLink: true, duplicate: true, delete: true },
      };
    case 'HIDDEN':
      return {
        title: 'Taken out of view',
        body: 'A moderator took this note out of view, so it stays as it is.',
        tone: 'attention',
        detail: 'hidden',
        actions: { ...none, duplicate: true, delete: true },
      };
    case 'BANNED':
      return {
        title: 'Your account can only read for now',
        body: 'Writing is paused on your account, so this note stays as it is. Reach out to a moderator if you think this is a mistake.',
        tone: 'quiet',
        detail: null,
        actions: none,
      };
    default:
      return {
        title: 'This note cannot change right now',
        body: 'You can still read it here.',
        tone: 'quiet',
        detail: null,
        actions: { ...none, delete: true },
      };
  }
}

/** Toast when a lock lands while the writer is in the editor. */
export function lockedWhileEditingMessage(reason: NoteLockReason | null): string {
  if (reason === 'IN_REVIEW') return 'A moderator just opened this note, so it cannot change now.';
  return 'This note cannot change right now.';
}
