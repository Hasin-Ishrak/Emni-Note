export const USER_ROLES = ['AUTHOR', 'VIEWER', 'MODERATOR', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Roles that may write notes and use the publishing queue. */
export const WRITER_ROLES = ['AUTHOR', 'MODERATOR', 'ADMIN'] as const satisfies readonly UserRole[];
/** Roles that may approve, decline, hide, and unhide notes. */
export const MODERATION_ROLES = ['MODERATOR', 'ADMIN'] as const satisfies readonly UserRole[];
/** Roles whose own notes go live without review. */
export const SELF_PUBLISHING_ROLES = ['MODERATOR', 'ADMIN'] as const satisfies readonly UserRole[];

export function canModerate(role: UserRole | null | undefined): boolean {
  return role === 'MODERATOR' || role === 'ADMIN';
}

export function canWrite(role: UserRole | null | undefined): boolean {
  return role === 'AUTHOR' || role === 'MODERATOR' || role === 'ADMIN';
}

export const NOTE_CATEGORIES = ['DAILY', 'LONG_TERM'] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

export const NOTE_STATUSES = [
  'DRAFT',
  'QUEUED',
  'PUBLISHING',
  'PENDING_REVIEW',
  'PUBLISHED',
  'REJECTED',
  'FAILED',
] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

/**
 * Why the writer cannot change a note right now. `null` on a note means it is editable.
 * - QUEUED: in the waiting room (take it out first)
 * - PUBLISHING: being sent this moment
 * - IN_REVIEW: a moderator has opened it for review
 * - REVIEWED: a moderator already decided (declined notes stay as they are)
 * - PUBLISHED: live; published notes are never edited
 * - HIDDEN: a moderator took it out of view
 * - BANNED: the writer's account can only read
 */
export const NOTE_LOCK_REASONS = [
  'QUEUED',
  'PUBLISHING',
  'IN_REVIEW',
  'REVIEWED',
  'PUBLISHED',
  'HIDDEN',
  'BANNED',
] as const;
export type NoteLockReason = (typeof NOTE_LOCK_REASONS)[number];

export const REVIEW_DECISIONS = ['APPROVED', 'DECLINED'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const SHARE_CHANNELS = ['LINK', 'X', 'LINKEDIN', 'WHATSAPP', 'NATIVE'] as const;
export type ShareChannel = (typeof SHARE_CHANNELS)[number];

export const PUBLISH_JOB_STATUSES = ['PENDING', 'ACTIVE', 'COMPLETED', 'FAILED'] as const;
export type PublishJobStatus = (typeof PUBLISH_JOB_STATUSES)[number];

export const ATTACHMENT_STATUSES = ['UPLOADED', 'VERIFIED', 'FAILED'] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];

export const AUDIT_OUTCOMES = ['SUCCESS', 'FAILURE'] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export const AUDIT_SEVERITIES = ['INFO', 'WARN', 'ERROR'] as const;
export type AuditSeverity = (typeof AUDIT_SEVERITIES)[number];

export const AUDIT_ACTIONS = [
  'auth.register',
  'auth.login',
  'auth.login_failed',
  'auth.logout',
  'user.role_changed',
  'user.deleted',
  'note.created',
  'note.updated',
  'note.deleted',
  'note.queued',
  'note.dequeued',
  'queue.reordered',
  'queue.post_all',
  'note.reviewed',
  'comment.created',
  'comment.deleted',
  'note.liked',
  'note.shared',
  'note.published',
  'note.auto_approved',
  'note.publish_failed',
  'user.profile_updated',
  'user.password_changed',
  'user.trusted',
  'user.untrusted',
  'note.hidden',
  'note.unhidden',
  'queue.recovered',
  'queue.moved',
  'note.retried',
  'note.posted',
  'attachment.added',
  'attachment.removed',
  'notes.announced',
  'audit.pruned',
  'user.banned',
  'user.unbanned',
  'note.review_claimed',
  'note.review_released',
  'note.duplicated',
  'http.error',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
