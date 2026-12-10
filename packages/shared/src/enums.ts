export const USER_ROLES = ['AUTHOR', 'VIEWER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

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

export const REVIEW_DECISIONS = ['APPROVED', 'DECLINED'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const SHARE_CHANNELS = ['LINK', 'X', 'LINKEDIN', 'WHATSAPP', 'NATIVE'] as const;
export type ShareChannel = (typeof SHARE_CHANNELS)[number];

export const PUBLISH_JOB_STATUSES = ['PENDING', 'ACTIVE', 'COMPLETED', 'FAILED'] as const;
export type PublishJobStatus = (typeof PUBLISH_JOB_STATUSES)[number];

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
  'queue.recovered',
  'audit.pruned',
  'http.error',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
