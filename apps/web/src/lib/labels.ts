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

/** Roles that may write and use the queue. */
export function canWriteRole(role: string | null | undefined): boolean {
  return role === 'AUTHOR' || role === 'MODERATOR' || role === 'ADMIN';
}

/** Roles that may review, hide and unhide posts. */
export function canModerateRole(role: string | null | undefined): boolean {
  return role === 'MODERATOR' || role === 'ADMIN';
}
