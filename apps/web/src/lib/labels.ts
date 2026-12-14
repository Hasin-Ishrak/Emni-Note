/**
 * Human labels for enum values. Never render a raw enum (PENDING_REVIEW,
 * LONG_TERM...) in the UI: go through these helpers instead.
 *
 * The maps live in @emni/shared (packages/shared/src/labels.ts) and are
 * re-exported here. The helpers below accept plain strings and fall back to
 * a humanized form, so an enum value added later never leaks as raw text.
 */
import {
  AUDIT_OUTCOME_LABELS,
  AUDIT_SEVERITY_LABELS,
  HIDDEN_LABEL,
  NOTE_CATEGORY_LABELS,
  NOTE_STATUS_LABELS,
  PUBLISH_JOB_STATUS_LABELS,
  REVIEW_DECISION_LABELS,
  TRUST_LABELS,
  USER_ROLE_LABELS,
  type NoteLockReason,
} from '@emni/shared';

export {
  AUDIT_OUTCOME_LABELS,
  AUDIT_SEVERITY_LABELS,
  HIDDEN_LABEL,
  NOTE_CATEGORY_LABELS,
  NOTE_STATUS_LABELS,
  PUBLISH_JOB_STATUS_LABELS,
  REVIEW_DECISION_LABELS,
  TRUST_LABELS,
  USER_ROLE_LABELS,
};

/** Short, quiet descriptions shown under status counts. */
export const NOTE_STATUS_HINTS: Record<string, string> = {
  DRAFT: 'still on your desk',
  QUEUED: 'waiting their turn',
  PUBLISHING: 'on their way out',
  PENDING_REVIEW: 'with a reviewer',
  PUBLISHED: 'out in the world',
  REJECTED: 'waiting for edits',
  FAILED: 'ready to try again',
  HIDDEN: 'kept out of view',
};

const NOTE_CATEGORY_LONG_LABELS: Record<string, string> = {
  DAILY: 'Daily note',
  LONG_TERM: 'Long read',
};

const SHARE_CHANNEL_LABELS: Record<string, string> = {
  LINK: 'Link',
  X: 'X',
  LINKEDIN: 'LinkedIn',
  WHATSAPP: 'WhatsApp',
  NATIVE: 'Device share',
};

/**
 * Last resort for a value no map knows yet: "LONG_TERM" becomes "Long term",
 * "note.publish_failed" becomes "Note publish failed". Never shows _ or -.
 */
export function humanize(value: string): string {
  const words = value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-.:/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!words) return '';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function lookup(map: Readonly<Record<string, string>>, value: string | null | undefined): string {
  if (!value) return '';
  return map[value] ?? humanize(value);
}

/** "PENDING_REVIEW" → "In review". Pass hiddenAt to get "Hidden" for hidden notes. */
export function statusLabel(status: string | null | undefined, hiddenAt?: string | null): string {
  if (hiddenAt || status === 'HIDDEN') return HIDDEN_LABEL;
  return lookup(NOTE_STATUS_LABELS, status);
}

export function statusHint(status: string | null | undefined): string {
  return status ? (NOTE_STATUS_HINTS[status] ?? '') : '';
}

/** "LONG_TERM" → "Long read". */
export const categoryLabel = (category: string | null | undefined): string =>
  lookup(NOTE_CATEGORY_LABELS, category);

/** "DAILY" → "Daily note". */
export const categoryLongLabel = (category: string | null | undefined): string =>
  lookup(NOTE_CATEGORY_LONG_LABELS, category);

export const roleLabel = (role: string | null | undefined): string =>
  lookup(USER_ROLE_LABELS, role);

export const reviewDecisionLabel = (decision: string | null | undefined): string =>
  lookup(REVIEW_DECISION_LABELS, decision);

export const shareChannelLabel = (channel: string | null | undefined): string =>
  lookup(SHARE_CHANNEL_LABELS, channel);

export const publishJobStatusLabel = (status: string | null | undefined): string =>
  lookup(PUBLISH_JOB_STATUS_LABELS, status);

export const auditOutcomeLabel = (outcome: string | null | undefined): string =>
  lookup(AUDIT_OUTCOME_LABELS, outcome);

export const auditSeverityLabel = (severity: string | null | undefined): string =>
  lookup(AUDIT_SEVERITY_LABELS, severity);

/* -------------------------------------------------------------------------- */
/* Edit locks                                                                  */
/* -------------------------------------------------------------------------- */

/** Short reason on the lock chip beside a note the writer cannot change. */
export const NOTE_LOCK_REASON_LABELS: Record<NoteLockReason, string> = {
  QUEUED: 'Locked while waiting',
  PUBLISHING: 'Locked while sending',
  IN_REVIEW: 'Being reviewed',
  REVIEWED: 'Locked after review',
  PUBLISHED: 'Locked once live',
  HIDDEN: 'Locked while hidden',
  BANNED: 'Read only for now',
};

/** One calm sentence on why the note is locked and what the writer can still do. */
export const NOTE_LOCK_REASON_DESCRIPTIONS: Record<NoteLockReason, string> = {
  QUEUED: 'It is in the waiting room. Take it out to make changes.',
  PUBLISHING: 'It is on its way out right now, so it stays as it is.',
  IN_REVIEW: 'A moderator is reading it now. You will hear back soon.',
  REVIEWED: 'A moderator has decided, so it stays as it is. You can start a new draft from it.',
  PUBLISHED: 'Live notes stay as they are. You can start a new draft from it.',
  HIDDEN: 'A moderator took it out of view, so it stays as it is.',
  BANNED: 'Your account can read notes for now, but not write them.',
};

/** Shown while a moderator holds a review claim on the note. */
export const NOTE_IN_REVIEW_LINE = 'A moderator is reading it now';

/** Shown on a note waiting for review that nobody has opened yet. */
export const NOTE_POLISH_HINT = 'You can still polish it until a moderator opens it';

/** "IN_REVIEW" → "Being reviewed". Empty for an editable note. */
export const lockReasonLabel = (reason: string | null | undefined): string =>
  lookup(NOTE_LOCK_REASON_LABELS, reason);

/** "IN_REVIEW" → "A moderator is reading it now. You will hear back soon." */
export function lockReasonDescription(reason: string | null | undefined): string {
  if (!reason) return '';
  return (
    (NOTE_LOCK_REASON_DESCRIPTIONS as Record<string, string>)[reason] ??
    'This note stays as it is for now.'
  );
}

/* -------------------------------------------------------------------------- */
/* Read only accounts (banned)                                                 */
/* -------------------------------------------------------------------------- */

/** Every line a banned person may read, so one place keeps the voice steady. */
export const READ_ONLY_COPY = {
  banner: 'Your account can read notes, but writing, commenting and sharing are paused.',
  short: 'Your account can only read for now.',
  write: 'Writing is paused while your account can only read.',
  comment: 'Commenting is paused while your account can only read.',
  like: 'Liking is paused while your account can only read.',
  share: 'Sharing is paused while your account can only read.',
  moderate: 'Moderation is paused while your account can only read.',
  hint: 'Reach out to a moderator if you think this is a mistake.',
  welcomeBack: 'Welcome back. You can write again.',
} as const;

/** Roles that may write and use the queue. */
export function canWriteRole(role: string | null | undefined): boolean {
  return role === 'AUTHOR' || role === 'MODERATOR' || role === 'ADMIN';
}

/** Roles that may review, hide and unhide posts. */
export function canModerateRole(role: string | null | undefined): boolean {
  return role === 'MODERATOR' || role === 'ADMIN';
}
