export const API_PREFIX = '/api/v1';

export const QUEUE_NAME = 'notes-publish';
export const JOB_PUBLISH_NOTE = 'publish-note';
export const JOB_FINALIZE_PUBLISH = 'finalize-publish';

export const DEFAULT_QUEUE_CAPACITY = 10;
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
} as const;
export type SseEventName = (typeof SSE_EVENTS)[keyof typeof SSE_EVENTS];

export const redisKeys = {
  noteCache: (noteId: string) => `emni:cache:note:${noteId}`,
  noteCacheVersion: (authorId: string) => `emni:cache:ver:notes:${authorId}`,
  schedulerLock: 'emni:lock:scheduler:recover',
  authorChannel: (authorId: string) => `emni:events:author:${authorId}`,
  adminChannel: 'emni:events:admin',
} as const;

export const PAGINATION_DEFAULT_LIMIT = 20;
export const PAGINATION_MAX_LIMIT = 50;
