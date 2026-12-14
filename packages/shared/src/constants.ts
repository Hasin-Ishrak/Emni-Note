export const API_PREFIX = '/api/v1';

export const QUEUE_NAME = 'notes-publish';
export const JOB_PUBLISH_NOTE = 'publish-note';
export const JOB_FINALIZE_PUBLISH = 'finalize-publish';

export const JOB_ATTEMPTS = 3;
export const JOB_BACKOFF_MS = 5_000;

export const ACCESS_COOKIE = 'emni_at';
export const REFRESH_COOKIE = 'emni_rt';
export const CSRF_COOKIE = 'emni_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export const SSE_EVENTS = {
  snapshot: 'snapshot',
  queueUpdated: 'queue.updated',
  notePublishing: 'note.publishing',
  notePublished: 'note.published',
  noteFailed: 'note.failed',
  noteReviewed: 'note.reviewed',
  /** A publish attempt failed but BullMQ will try again. */
  noteRetrying: 'note.retrying',
  /** Progress of the running Post all batch (drip feed). */
  queueBatch: 'queue.batch',
  noteHidden: 'note.hidden',
  noteUnhidden: 'note.unhidden',
  /** Public channel (`GET /events/public`): new notes went live. */
  notesAnnounced: 'notes.announced',
  /** Public channel: first frame after connecting. */
  ready: 'ready',
  /** Author channel: the account was banned or unbanned. Payload: `AccountStatusEvent`. */
  accountStatus: 'account.status',
  /** Author channel: a moderator opened (or let go of) one of the writer's notes. Payload: `NoteReviewClaimEvent`. */
  noteReviewClaim: 'note.review_claim',
} as const;

/** Most images one note may carry. */
export const MAX_NOTE_IMAGES = 3;
/** A moderator's review claim locks the note for the writer this long, unless released sooner. */
export const REVIEW_CLAIM_TTL_MS = 15 * 60 * 1000;
/** Longest ban message a moderator may leave. */
export const BAN_MESSAGE_MAX = 500;
/** Days of history in the dashboard activity charts. */
export const DASHBOARD_ACTIVITY_DAYS = 14;
export type SseEventName = (typeof SSE_EVENTS)[keyof typeof SSE_EVENTS];

export const redisKeys = {
  noteCache: (noteId: string) => `emni:cache:note:${noteId}`,
  noteCacheVersion: (authorId: string) => `emni:cache:ver:notes:${authorId}`,
  schedulerLock: 'emni:lock:scheduler:recover',
  authorChannel: (authorId: string) => `emni:events:author:${authorId}`,
  adminChannel: 'emni:events:admin',
  publicChannel: 'emni:events:public',
  /** Capped list of recent announcements, newest first. */
  publicLog: 'emni:events:public:log',
  announceLock: 'emni:lock:scheduler:announce',
  mediaCleanupLock: 'emni:lock:scheduler:media',
} as const;

/** Most notes listed in one `notes.announced` event. */
export const ANNOUNCE_MAX_NOTES = 5;
/** Most rows a queue snapshot (SSE `snapshot` / `queue.updated`) carries. */
export const QUEUE_SNAPSHOT_MAX_SLOTS = 100;

export const PAGINATION_DEFAULT_LIMIT = 20;
export const PAGINATION_MAX_LIMIT = 50;
