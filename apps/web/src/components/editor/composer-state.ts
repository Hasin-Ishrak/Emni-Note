import type { NoteStatus } from '@emni/shared';

/**
 * The composer's flow, worked out from plain facts: Write, add Images if you
 * like, then Post. Drafts save quietly while you write, so there is no draft
 * button. Every gated button reads its state and reason from here, so the
 * stepper, the buttons and their tooltips always agree.
 *
 * Copy rule: no underscores, hyphens or dashes in any sentence below.
 */

export const TITLE_MIN = 3;
export const TITLE_MAX = 200;
/** Title used when a draft is saved before the writer has given it one. */
export const UNTITLED = 'Untitled note';

/** Statuses a writer may post (or post again) from the composer. */
export const POSTABLE: readonly NoteStatus[] = ['DRAFT', 'FAILED'];
/** @deprecated Same as POSTABLE; kept for older imports. */
export const QUEUEABLE = POSTABLE;
/** Statuses in which the writer may change a note's images. */
export const IMAGE_EDITABLE: readonly NoteStatus[] = ['DRAFT', 'FAILED'];

export function isPostable(status: NoteStatus | null | undefined): boolean {
  return !status || POSTABLE.includes(status);
}
/** @deprecated Use isPostable. */
export const isQueueable = isPostable;

export function canEditImages(status: NoteStatus | null | undefined): boolean {
  return !status || IMAGE_EDITABLE.includes(status);
}

export interface ComposerFacts {
  status: NoteStatus | null;
  title: string;
  /** The body holds at least one visible character. */
  hasBody: boolean;
  /** Title, kind or body differ from the last save. */
  dirty: boolean;
  /** A save (autosave or update) is running. */
  saving: boolean;
  /** Post is running: saving, uploading photos, then sending. */
  posting: boolean;
  savedImages: number;
  /** Photos picked and waiting on this device until Post. */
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
  if (length === 0) return 'Add a title to post.';
  if (length < TITLE_MIN) return `A title needs at least ${TITLE_MIN} characters.`;
  if (length > TITLE_MAX) return `Keep the title within ${TITLE_MAX} characters.`;
  return null;
}

export function isTextValid(title: string, hasBody: boolean): boolean {
  return titleProblem(title) === null && hasBody;
}

/** Images open from the start, and stay open until the note is sent. */
export function imagesGate(facts: Pick<ComposerFacts, 'status'>): Gate {
  if (!canEditImages(facts.status)) {
    return shut('Images stay as they are once a note is sent.');
  }
  return open;
}

/** Why a note that has already left the desk cannot be posted again. */
export function sentReason(status: NoteStatus): string {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'Already posted. It is waiting for a moderator.';
    case 'QUEUED':
      return 'Already in the waiting room.';
    case 'PUBLISHING':
      return 'On its way out right now.';
    case 'PUBLISHED':
      return 'Already live.';
    case 'REJECTED':
      return 'Notes that were sent back stay as they are.';
    default:
      return 'This note cannot be posted right now.';
  }
}

/** "Post": a title, a few words, and nothing still running. No other step needed. */
export function postGate(facts: ComposerFacts): Gate {
  if (facts.status && !isPostable(facts.status)) return shut(sentReason(facts.status));
  if (facts.posting) return shut('Adding your note to the waiting room.');
  const problem = titleProblem(facts.title);
  if (problem) return shut(problem);
  if (!facts.hasBody) return shut('Write a few words to post.');
  if (facts.uploading) return shut('Wait for your photos to finish.');
  return open;
}

/** "Update post": for a note waiting for review that no moderator has opened yet. */
export function updateGate(facts: ComposerFacts): Gate {
  if (facts.saving) return shut('Saving your changes now.');
  const problem = titleProblem(facts.title);
  if (problem) return shut(problem);
  if (!facts.hasBody) return shut('Write a few words first.');
  if (!facts.dirty) return shut('Nothing changed yet.');
  return open;
}

/** Drafts save themselves once the note has a real title and some words. */
export function shouldAutosave(
  facts: Pick<ComposerFacts, 'status' | 'dirty' | 'title' | 'hasBody'>,
): boolean {
  if (!isPostable(facts.status)) return false;
  if (!facts.dirty) return false;
  return titleProblem(facts.title) === null && facts.hasBody;
}

/** The title a quiet save sends: the writer's own, or a placeholder until it is long enough. */
export function autosaveTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length < TITLE_MIN) return UNTITLED;
  return trimmed.slice(0, TITLE_MAX);
}

export type StepId = 'write' | 'images' | 'post';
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

function photoCount(count: number): string {
  return count === 1 ? '1 photo' : `${count} photos`;
}

export function deriveSteps(facts: ComposerFacts): ComposerStep[] {
  const textValid = isTextValid(facts.title, facts.hasBody);
  const sent = Boolean(facts.status) && !isPostable(facts.status);
  const write: ComposerStep = {
    id: 'write',
    label: 'Write',
    state: textValid || sent ? 'complete' : 'current',
    hint: textValid || sent ? 'Ready' : 'Title and words',
  };

  const photos = facts.savedImages + facts.stagedImages;
  const images: ComposerStep = !imagesGate(facts).enabled
    ? {
        id: 'images',
        label: 'Images',
        state: 'complete',
        hint: facts.savedImages > 0 ? photoCount(facts.savedImages) : 'None added',
      }
    : facts.uploading
      ? { id: 'images', label: 'Images', state: 'current', hint: 'Uploading…' }
      : photos > 0
        ? { id: 'images', label: 'Images', state: 'complete', hint: `${photoCount(photos)} added` }
        : { id: 'images', label: 'Images', state: 'optional', hint: 'Optional' };

  let post: ComposerStep;
  if (sent) {
    post = {
      id: 'post',
      label: 'Post',
      state: 'complete',
      hint:
        facts.status === 'QUEUED'
          ? 'In the waiting room'
          : facts.status === 'PENDING_REVIEW'
            ? 'Waiting for review'
            : 'Posted',
    };
  } else if (postGate(facts).enabled) {
    post = { id: 'post', label: 'Post', state: 'current', hint: 'Ready when you are' };
  } else {
    post = { id: 'post', label: 'Post', state: 'upcoming', hint: 'After writing' };
  }

  return [write, images, post];
}

/** The leave dialog's description: only photos can be lost, words save themselves. */
export function leaveCopy({ staged }: { staged: number }): string {
  return staged === 1
    ? 'The photo you added is only on this device until you post. Leaving lets it go. Your words are saved.'
    : 'The photos you added are only on this device until you post. Leaving lets them go. Your words are saved.';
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
  if (new Date(now).toDateString() === at.toDateString())
    return `Saved at ${timeFormat.format(at)}`;
  return `Saved ${dateFormat.format(at)}`;
}
