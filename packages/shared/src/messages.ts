import type { AuditSeverity } from './enums';

export interface ErrorDefinition {
  status: number;
  /** Plain-language sentence shown to the end user. */
  user: string;
  /** Operator-facing sentence shown in the admin audit log. */
  admin: string;
  /** What the user or admin can do next. */
  hint: string;
  severity: AuditSeverity;
}

export const errors = {
  VALIDATION_FAILED: {
    status: 400,
    user: 'Some of the details are not valid. Check the highlighted fields and try again.',
    admin: 'Request rejected by schema validation.',
    hint: 'Correct the highlighted fields.',
    severity: 'WARN',
  },
  UNAUTHENTICATED: {
    status: 401,
    user: 'Please sign in to continue.',
    admin: 'No valid session was presented.',
    hint: 'Sign in, or refresh the session.',
    severity: 'WARN',
  },
  FORBIDDEN: {
    status: 403,
    user: "You don't have permission to do that.",
    admin: 'Role check denied the request.',
    hint: 'Use an account with the required role.',
    severity: 'WARN',
  },
  NOT_FOUND: {
    status: 404,
    user: "We couldn't find that. It may have been removed.",
    admin: 'Requested entity does not exist or is not visible to this actor.',
    hint: 'Refresh the list and pick an existing item.',
    severity: 'INFO',
  },
  CONFLICT: {
    status: 409,
    user: 'That action conflicts with the current state. Refresh and try again.',
    admin: 'State conflict detected.',
    hint: 'Refresh the page to load the latest state.',
    severity: 'WARN',
  },
  QUEUE_FULL: {
    status: 409,
    user: 'Your queue is full (10 of 10). Publish or remove a note before adding another.',
    admin: 'Queue capacity reached; no slot was assigned.',
    hint: 'Dequeue a note or wait for in-flight notes to finish publishing.',
    severity: 'WARN',
  },
  INVALID_TRANSITION: {
    status: 409,
    user: 'This note already moved on. Refresh to see its latest state.',
    admin: 'Requested status transition is not allowed from the current status.',
    hint: 'Refresh and retry from the current state.',
    severity: 'WARN',
  },
  NOTE_NOT_OWNED: {
    status: 403,
    user: 'This note belongs to another author.',
    admin: 'Ownership check failed.',
    hint: 'Open the note from your own dashboard.',
    severity: 'WARN',
  },
  REVIEW_MESSAGE_REQUIRED: {
    status: 400,
    user: 'Add a short message explaining your decision — the author will see it.',
    admin: 'Review submitted without a message.',
    hint: 'Write at least 5 characters.',
    severity: 'WARN',
  },
  RATE_LIMITED: {
    status: 429,
    user: "That's a lot of requests. Wait a few seconds and try again.",
    admin: 'Throttler limit exceeded.',
    hint: 'Reduce request frequency.',
    severity: 'WARN',
  },
  DB_UNAVAILABLE: {
    status: 503,
    user: "We can't reach the database right now. Nothing was saved.",
    admin: 'Postgres connection failed or timed out.',
    hint: 'Check the database service and connection pool, then retry.',
    severity: 'ERROR',
  },
  REDIS_UNAVAILABLE: {
    status: 503,
    user: 'The service is briefly busy. Try again in a moment.',
    admin: 'Redis was unreachable; cache bypassed or queue unavailable.',
    hint: 'Check Redis connectivity and memory policy.',
    severity: 'ERROR',
  },
  QUEUE_UNAVAILABLE: {
    status: 503,
    user: "Publishing is temporarily unavailable. Your notes are queued and we'll retry.",
    admin: 'BullMQ queue operation failed.',
    hint: 'Check Redis and the queue worker, then let the scheduler retry.',
    severity: 'ERROR',
  },
  JOB_FAILED: {
    status: 500,
    user: "This note couldn't be published. We'll retry automatically.",
    admin: 'Publishing job failed after all retries.',
    hint: 'Inspect the job error and re-enqueue from the scheduler.',
    severity: 'ERROR',
  },
  INTERNAL: {
    status: 500,
    user: 'Something went wrong on our side. Please try again.',
    admin: 'Unhandled server error.',
    hint: 'Search the server log by requestId.',
    severity: 'ERROR',
  },
} as const satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof errors;

export interface NoticeDefinition {
  tone: 'success' | 'info';
  user: string;
  admin: string;
}

export const notices = {
  NOTE_CREATED: { tone: 'success', user: 'Note saved as a draft.', admin: 'Note created.' },
  NOTE_UPDATED: { tone: 'success', user: 'Note updated.', admin: 'Note updated.' },
  NOTE_DELETED: { tone: 'success', user: 'Note deleted.', admin: 'Note deleted.' },
  NOTE_QUEUED: {
    tone: 'success',
    user: 'Note added to your queue.',
    admin: 'Note queued with a slot position.',
  },
  NOTE_DEQUEUED: {
    tone: 'success',
    user: 'Note removed from the queue.',
    admin: 'Note removed from the queue.',
  },
  QUEUE_REORDERED: {
    tone: 'success',
    user: 'Queue order updated.',
    admin: 'Queue positions rewritten.',
  },
  QUEUE_POSTED: {
    tone: 'success',
    user: 'Publishing started. Watch the progress bar.',
    admin: 'Post-all enqueued one job per queued note.',
  },
  NOTE_APPROVED: {
    tone: 'success',
    user: 'Note approved and published.',
    admin: 'Approved note is live on the public feed.',
  },
  NOTE_DECLINED: {
    tone: 'info',
    user: 'Note declined. The author can see your message.',
    admin: 'Declined note returned to the author with a message.',
  },
  QUEUE_RECOVERED: {
    tone: 'info',
    user: 'Recovered notes are being published again.',
    admin: 'Scheduler re-enqueued stale notes.',
  },
  ROLE_UPDATED: {
    tone: 'success',
    user: 'Role updated.',
    admin: 'User role changed and audited.',
  },
  COMMENT_ADDED: { tone: 'success', user: 'Comment posted.', admin: 'Comment created.' },
  COMMENT_DELETED: { tone: 'success', user: 'Comment deleted.', admin: 'Comment deleted.' },
  SHARE_RECORDED: { tone: 'success', user: 'Share link ready.', admin: 'Share recorded.' },
} as const satisfies Record<string, NoticeDefinition>;

export type NoticeCode = keyof typeof notices;

export interface ApiNotice {
  code: NoticeCode;
  tone: 'success' | 'info';
  text: string;
}
