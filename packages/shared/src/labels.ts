import type {
  AttachmentStatus,
  AuditOutcome,
  AuditSeverity,
  NoteCategory,
  NoteStatus,
  PublishJobStatus,
  ReviewDecision,
  UserRole,
} from './enums';

/**
 * Human labels for enum values. Raw enum values are never shown in the UI;
 * read them through these maps instead.
 */
export const NOTE_STATUS_LABELS: Record<NoteStatus, string> = {
  DRAFT: 'Draft',
  QUEUED: 'Waiting',
  PUBLISHING: 'Sending',
  PENDING_REVIEW: 'In review',
  PUBLISHED: 'Live',
  REJECTED: 'Needs changes',
  FAILED: 'Did not send',
};

/** Shown instead of the status label when a live note has been hidden by a moderator. */
export const HIDDEN_LABEL = 'Hidden';

export const NOTE_CATEGORY_LABELS: Record<NoteCategory, string> = {
  DAILY: 'Daily',
  LONG_TERM: 'Long read',
};

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  AUTHOR: 'Author',
  VIEWER: 'Viewer',
  MODERATOR: 'Moderator',
  ADMIN: 'Admin',
};

export const REVIEW_DECISION_LABELS: Record<ReviewDecision, string> = {
  APPROVED: 'Approved',
  DECLINED: 'Sent back',
};

export const PUBLISH_JOB_STATUS_LABELS: Record<PublishJobStatus, string> = {
  PENDING: 'Waiting',
  ACTIVE: 'Sending',
  COMPLETED: 'Sent',
  FAILED: 'Did not send',
};

export const ATTACHMENT_STATUS_LABELS: Record<AttachmentStatus, string> = {
  UPLOADED: 'Uploaded',
  VERIFIED: 'Ready',
  FAILED: 'Not sent',
};

export const AUDIT_OUTCOME_LABELS: Record<AuditOutcome, string> = {
  SUCCESS: 'Done',
  FAILURE: 'Refused',
};

export const AUDIT_SEVERITY_LABELS: Record<AuditSeverity, string> = {
  INFO: 'Info',
  WARN: 'Warning',
  ERROR: 'Error',
};

/** Trust state of a writer, as shown in the admin users table. */
export const TRUST_LABELS = {
  trusted: 'Trusted',
  untrusted: 'Reviewed',
} as const;

/** Label for a note, taking the hidden flag into account. */
export function noteStatusLabel(status: NoteStatus, hiddenAt?: string | null): string {
  return hiddenAt ? HIDDEN_LABEL : NOTE_STATUS_LABELS[status];
}
