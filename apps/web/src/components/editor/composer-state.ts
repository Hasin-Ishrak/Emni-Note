import type { NoteStatus } from '@emni/shared';

/**
 * The composer's staged flow, worked out from plain facts: Write, then Images,
 * then Send. Every gated button reads its state and its reason from here, so
 * the stepper, the buttons and their tooltips always agree.
 *
 * Copy rule: no underscores, hyphens or dashes in any sentence below.
 */

export const TITLE_MIN = 3;
export const TITLE_MAX = 200;

/** Statuses that may join the waiting room. */
export const QUEUEABLE: readonly NoteStatus[] = ['DRAFT', 'FAILED'];
/** Statuses in which the writer may change a note's images. */
export const IMAGE_EDITABLE: readonly NoteStatus[] = ['DRAFT', 'FAILED'];

export function isQueueable(status: NoteStatus | null | undefined): boolean {
  return !status || QUEUEABLE.includes(status);
}

export function canEditImages(status: NoteStatus | null | undefined): boolean {
  return !status || IMAGE_EDITABLE.includes(status);
}

export interface ComposerFacts {
  /** The note exists on the server. */
  hasId: boolean;
  status: NoteStatus | null;
  title: string;
  /** The body holds at least one visible character. */
  hasBody: boolean;
  /** Title, kind or body differ from the last save. */
  dirty: boolean;
  saving: boolean;
  savedImages: number;
  /** Photos picked but not saved yet, including ones whose save failed. */
  stagedImages: number;
  /** Some photos are uploading right now. */
  uploading: boolean;
}

export interface Gate {
  enabled: boolean;
  /** Why the action is not available, in one calm sentence. Null when enabled. */
  reason: string | null;
}

const open: Gate = { enabled: true, reason: null };
const shut = (reason: string): Gate => ({ enabled: false, reason });

export function titleProblem(title: string): string | null {
  const length = title.trim().length;
  if (length === 0) return 'Add a title to save.';
  if (length < TITLE_MIN) return `A title needs at least ${TITLE_MIN} characters.`;
  if (length > TITLE_MAX) return `Keep the title within ${TITLE_MAX} characters.`;
  return null;
}

export function isTextValid(title: string, hasBody: boolean): boolean {
  return titleProblem(title) === null && hasBody;
}

/** "Save draft": lights up once the text is valid and something changed. */
export function saveGate(facts: ComposerFacts): Gate {
  if (facts.saving) return shut('Saving your words now.');
  const problem = titleProblem(facts.title);
  if (problem) return shut(problem);
  if (!facts.hasBody) return shut('Write a few words to save.');
  if (!facts.dirty) return shut('Everything is saved.');
  return open;
}

/** The images section opens once the note has been saved, while it is still on the desk. */
export function imagesGate(facts: Pick<ComposerFacts, 'hasId' | 'status'>): Gate {
  if (!facts.hasId) return shut('Save your draft first, then add images.');
  if (!canEditImages(facts.status)) {
    return shut('Images are settled once a note is sent. They stay as they are.');
  }
  return open;
}

/** Why a note that is already out of the desk cannot join the waiting room. */
export function sentReason(status: NoteStatus): string {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'Already sent. It is waiting for a moderator.';
    case 'QUEUED':
      return 'Already in the waiting room.';
    case 'PUBLISHING':
      return 'On its way out right now.';
    case 'PUBLISHED':
      return 'Already live.';
    case 'REJECTED':
      return 'Notes that were sent back stay as they are.';
    default:
      return 'This note cannot join the waiting room right now.';
  }
}

/** "Add to the waiting room": saved, nothing unsaved, no photos left to save. */
export function sendGate(facts: ComposerFacts): Gate {
  if (facts.status && !isQueueable(facts.status)) return shut(sentReason(facts.status));
  if (!facts.hasId) return shut('Save your draft first.');
  if (!isTextValid(facts.title, facts.hasBody)) return shut('Add a title and a few words first.');
  if (facts.saving) return shut('Saving your words now.');
  if (facts.dirty) return shut('Save your latest changes first.');
  if (facts.uploading) return shut('Wait for your photos to finish saving.');
  if (facts.stagedImages > 0) return shut('Save or remove the photos you added first.');
  return open;
}

export type StepId = 'write' | 'images' | 'send';
/**
 * complete: done. current: needs the writer now. optional: open, nothing needed.
 * upcoming: not reachable yet.
 */
export type StepState = 'complete' | 'current' | 'optional' | 'upcoming';

export interface ComposerStep {
  id: StepId;
  label: string;
  state: StepState;
  hint: string;
}

function photosSaved(count: number): string {
  return count === 1 ? '1 photo saved' : `${count} photos saved`;
}

export function deriveSteps(facts: ComposerFacts): ComposerStep[] {
  const textValid = isTextValid(facts.title, facts.hasBody);
  const writeDone = facts.hasId && !facts.dirty && textValid;
  const write: ComposerStep = {
    id: 'write',
    label: 'Write',
    state: writeDone ? 'complete' : 'current',
    hint: writeDone ? 'Saved' : facts.hasId ? 'Unsaved changes' : 'Title and words',
  };

  let images: ComposerStep;
  const imagesOpen = imagesGate(facts).enabled;
  if (!facts.hasId) {
    images = { id: 'images', label: 'Images', state: 'upcoming', hint: 'After your first save' };
  } else if (!imagesOpen) {
    images = {
      id: 'images',
      label: 'Images',
      state: 'complete',
      hint: facts.savedImages > 0 ? photosSaved(facts.savedImages) : 'None added',
    };
  } else if (facts.uploading) {
    images = { id: 'images', label: 'Images', state: 'current', hint: 'Saving photos…' };
  } else if (facts.stagedImages > 0) {
    images = { id: 'images', label: 'Images', state: 'current', hint: 'Photos to save' };
  } else if (facts.savedImages > 0) {
    images = {
      id: 'images',
      label: 'Images',
      state: 'complete',
      hint: photosSaved(facts.savedImages),
    };
  } else {
    images = { id: 'images', label: 'Images', state: 'optional', hint: 'Optional' };
  }

  let send: ComposerStep;
  if (facts.status && !isQueueable(facts.status)) {
    send = {
      id: 'send',
      label: 'Send',
      state: 'complete',
      hint: facts.status === 'PENDING_REVIEW' ? 'Waiting for review' : 'Sent',
    };
  } else if (sendGate(facts).enabled) {
    send = { id: 'send', label: 'Send', state: 'current', hint: 'Ready when you are' };
  } else {
    send = { id: 'send', label: 'Send', state: 'upcoming', hint: 'After saving' };
  }

  return [write, images, send];
}

/** The leave dialog's description, for unsaved words, unsaved photos, or both. */
export function leaveCopy({ dirty, staged }: { dirty: boolean; staged: number }): string {
  if (dirty && staged > 0) {
    return 'Your unsaved words and the photos you have not saved will be let go. The saved version stays on your desk.';
  }
  if (staged > 0) {
    return staged === 1
      ? 'The photo you added but did not save will be let go. Everything else is safe.'
      : 'The photos you added but did not save will be let go. Everything else is safe.';
  }
  return 'The words you wrote since your last save will be let go. The saved version stays on your desk.';
}

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "Saved just now", "Saved 2 min ago", "Saved at 14:05", "Saved 11 Dec 2026". */
export function savedLabel(savedAt: string | number | Date, now: number = Date.now()): string {
  const at = new Date(savedAt);
  if (Number.isNaN(at.getTime())) return 'Saved';
  const seconds = Math.max(0, Math.round((now - at.getTime()) / 1000));
  if (seconds < 45) return 'Saved just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Saved ${minutes} min ago`;
  if (new Date(now).toDateString() === at.toDateString()) return `Saved at ${timeFormat.format(at)}`;
  return `Saved ${dateFormat.format(at)}`;
}
