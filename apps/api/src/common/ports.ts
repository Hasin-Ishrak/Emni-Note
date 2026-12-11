/**
 * Cross-module ports. Implemented by the cache/events/queue modules and injected
 * by domain modules so the two halves can be built and typed independently.
 */

export abstract class NoteCachePort {
  abstract get(noteId: string): Promise<string | null>;
  abstract set(noteId: string, payload: string, ttlSeconds: number): Promise<void>;
  abstract invalidate(noteId: string, authorId: string): Promise<void>;
  abstract ttlSecondsUntilEndOfDay(timezone: string): number;
}

export interface AuthorEvent {
  event: string;
  payload: Record<string, unknown>;
}

export abstract class EventBusPort {
  abstract publishToAuthor(authorId: string, event: AuthorEvent): Promise<void>;
  abstract publishToAdmins(event: AuthorEvent): Promise<void>;
  abstract publishToPublic(event: AuthorEvent): Promise<void>;
}
