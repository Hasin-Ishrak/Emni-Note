'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  AccountStatusEvent,
  NoteProgressEvent,
  NoteReviewClaimEvent,
  PublicUserDto,
  NoteVisibilityEvent,
  QueueBatchDto,
  QueueBatchEvent,
  QueueSnapshotDto,
  ReviewEvent,
} from '@emni/shared';
import { API_BASE } from './api';
import { READ_ONLY_COPY } from './labels';
import { queryKeys, queueKeys } from './query-keys';

export type SseConnection = 'connecting' | 'open' | 'reconnecting' | 'closed';

export const AUTHOR_EVENT_NAMES = [
  'snapshot',
  'queue.updated',
  'queue.batch',
  'note.publishing',
  'note.published',
  'note.retrying',
  'note.failed',
  'note.reviewed',
  'note.hidden',
  'note.unhidden',
  'note.review_claim',
  'account.status',
  'heartbeat',
] as const;

export type AuthorEventName = (typeof AUTHOR_EVENT_NAMES)[number];

/** Typed view of one event, handed to `onEvent`. */
export type AuthorEventPayload =
  | { name: 'snapshot' | 'queue.updated'; data: QueueSnapshotDto }
  | { name: 'queue.batch'; data: QueueBatchEvent }
  | {
      name: 'note.publishing' | 'note.published' | 'note.retrying' | 'note.failed';
      data: NoteProgressEvent;
    }
  | { name: 'note.reviewed'; data: ReviewEvent }
  | { name: 'note.hidden' | 'note.unhidden'; data: NoteVisibilityEvent }
  | { name: 'note.review_claim'; data: NoteReviewClaimEvent }
  | { name: 'account.status'; data: AccountStatusEvent }
  | { name: 'heartbeat'; data: unknown };

export interface AuthorEvent {
  name: string;
  data: unknown;
  receivedAt: string;
}

export interface AuthorEventsResult {
  connection: SseConnection;
  lastEvent: AuthorEvent | null;
  snapshot: QueueSnapshotDto | null;
  progress: Record<string, NoteProgressEvent>;
}

export interface AuthorEventsOptions {
  /** Called once for every event, after the query cache has been updated. */
  onEvent?: (event: AuthorEventPayload) => void;
}

function parseEvent(event: MessageEvent<string>): unknown {
  if (!event.data) return null;
  try {
    return JSON.parse(event.data) as unknown;
  } catch {
    return null;
  }
}

function isQueueSnapshot(value: unknown): value is QueueSnapshotDto {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { slots?: unknown; used?: unknown };
  return Array.isArray(record.slots) && typeof record.used === 'number';
}

function isQueueBatch(value: unknown): value is QueueBatchEvent {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { batchId?: unknown; items?: unknown };
  return typeof record.batchId === 'string' && Array.isArray(record.items);
}

function isNoteProgress(value: unknown): value is NoteProgressEvent {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { noteId?: unknown; status?: unknown; progress?: unknown };
  return (
    typeof record.noteId === 'string' &&
    typeof record.status === 'string' &&
    typeof record.progress === 'number'
  );
}

function isAccountStatus(value: unknown): value is AccountStatusEvent {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<AccountStatusEvent>;
  return (
    typeof record.userId === 'string' &&
    (record.bannedAt === null || typeof record.bannedAt === 'string')
  );
}

function hasNoteId(value: unknown): value is { noteId: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { noteId?: unknown }).noteId === 'string'
  );
}

/**
 * Subscribes to the writer's SSE stream. EventSource cannot send custom headers,
 * so the session cookies travel via withCredentials. Reconnects with capped
 * exponential backoff; EventSource's own retry is bypassed so we can surface
 * connection state honestly.
 *
 * Open it once per tab: the SendDeskProvider owns the connection and shares it
 * through `useSendDeskEvents`.
 */
export function useAuthorEvents(
  enabled = true,
  options: AuthorEventsOptions = {},
): AuthorEventsResult {
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState<SseConnection>('connecting');
  const [lastEvent, setLastEvent] = useState<AuthorEvent | null>(null);
  const [snapshot, setSnapshot] = useState<QueueSnapshotDto | null>(null);
  const [progress, setProgress] = useState<Record<string, NoteProgressEvent>>({});

  const onEventRef = useRef(options.onEvent);
  useEffect(() => {
    onEventRef.current = options.onEvent;
  }, [options.onEvent]);

  const retryRef = useRef(3000);
  const timerRef = useRef<number | null>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const mountedRef = useRef(true);
  const queueRefreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) {
      setConnection('closed');
      return () => {
        mountedRef.current = false;
      };
    }

    let disposed = false;

    const record = (name: string, data: unknown) => {
      if (!mountedRef.current) return;
      setLastEvent({ name, data, receivedAt: new Date().toISOString() });
    };

    const emit = (event: AuthorEventPayload) => {
      try {
        onEventRef.current?.(event);
      } catch {
        // A listener must never break the stream.
      }
    };

    const invalidate = (queryKey: QueryKey) => {
      queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false }).catch(() => undefined);
    };

    // One burst of SSE events publishes several keys at once. Collect them in a
    // set and flush once after a short pause so the page only refetches a single
    // time and an in-flight request is never aborted mid-flight.
    const pendingKeys = new Map<string, QueryKey>();

    const refreshQueueLists = (...keys: QueryKey[]) => {
      const targets = keys.length > 0 ? keys : [queueKeys.page, queueKeys.snapshot];
      for (const key of targets) {
        pendingKeys.set(JSON.stringify(key), key);
      }
      if (queueRefreshTimerRef.current !== null) {
        window.clearTimeout(queueRefreshTimerRef.current);
      }
      queueRefreshTimerRef.current = window.setTimeout(() => {
        queueRefreshTimerRef.current = null;
        const queued = [...pendingKeys.values()];
        pendingKeys.clear();
        for (const key of queued) invalidate(key);
      }, 150);
    };

    const handle = (name: AuthorEventName, data: unknown) => {
      record(name, data);

      switch (name) {
        case 'snapshot':
        case 'queue.updated': {
          if (!isQueueSnapshot(data)) return;
          setSnapshot(data);
          queryClient.setQueryData<QueueSnapshotDto>(queueKeys.snapshot, data);
          if (data.batch !== undefined) {
            queryClient.setQueryData<QueueBatchDto | null>(queueKeys.batch, data.batch);
          }
          // The snapshot was just written above; only the page list needs a refetch.
          refreshQueueLists(queueKeys.page);
          emit({ name, data });
          return;
        }
        case 'queue.batch': {
          if (!isQueueBatch(data)) return;
          queryClient.setQueryData<QueueBatchDto | null>(queueKeys.batch, data);
          refreshQueueLists(queueKeys.page, queueKeys.snapshot);
          emit({ name, data });
          return;
        }
        case 'note.publishing':
        case 'note.published':
        case 'note.retrying':
        case 'note.failed': {
          if (!isNoteProgress(data)) return;
          setProgress((current) => ({ ...current, [data.noteId]: data }));
          if (name !== 'note.publishing') {
            refreshQueueLists(
              queueKeys.page,
              queueKeys.snapshot,
              queueKeys.batch,
              ['notes'],
              queryKeys.dashboardOverview,
            );
          }
          emit({ name, data });
          return;
        }
        case 'note.reviewed': {
          if (!hasNoteId(data)) return;
          refreshQueueLists(
            queueKeys.page,
            queueKeys.snapshot,
            queueKeys.batch,
            ['notes'],
            ['reviews'],
            queryKeys.dashboardOverview,
          );
          emit({ name, data: data as ReviewEvent });
          return;
        }
        case 'note.hidden':
        case 'note.unhidden': {
          if (!hasNoteId(data)) return;
          refreshQueueLists(['notes'], queryKeys.dashboardOverview);
          emit({ name, data: data as NoteVisibilityEvent });
          return;
        }
        case 'note.review_claim': {
          // A moderator opened (or let go of) one of this writer's notes: the
          // note's edit lock changed, so its detail, every list and the
          // dashboard need a fresh read.
          if (!hasNoteId(data)) return;
          refreshQueueLists(queryKeys.note(data.noteId), ['notes'], queryKeys.dashboardOverview);
          emit({ name, data: data as NoteReviewClaimEvent });
          return;
        }
        case 'account.status': {
          if (!isAccountStatus(data)) return;
          const banned = Boolean(data.bannedAt);
          // Flip the gates at once, then refetch for the full record (who banned, when).
          queryClient.setQueryData<PublicUserDto | null>(queryKeys.authMe, (current) =>
            current && current.id === data.userId
              ? {
                  ...current,
                  bannedAt: data.bannedAt,
                  banReason: data.banReason,
                  bannedBy: banned ? current.bannedBy : null,
                }
              : current,
          );
          invalidate(queryKeys.authMe);
          refreshQueueLists(['notes'], queryKeys.dashboardOverview);
          if (banned) {
            toast(READ_ONLY_COPY.short, {
              id: 'account-status',
              description: data.banReason?.trim()
                ? `A moderator left you a message: ${data.banReason.trim()}`
                : 'You can still read every note.',
              duration: 10_000,
            });
          } else {
            toast.success(READ_ONLY_COPY.welcomeBack, { id: 'account-status' });
          }
          emit({ name, data });
          return;
        }
        default:
          setConnection('open');
          emit({ name: 'heartbeat', data });
      }
    };

    const connect = () => {
      if (disposed) return;
      const source = new EventSource(`${API_BASE}/events/stream`, { withCredentials: true });
      sourceRef.current = source;

      source.onopen = () => {
        if (disposed) return;
        retryRef.current = 3000;
        setConnection('open');
      };

      source.onerror = () => {
        source.close();
        if (disposed) return;
        setConnection('reconnecting');
        const delay = retryRef.current;
        retryRef.current = Math.min(Math.round(delay * 1.7), 15_000);
        timerRef.current = window.setTimeout(connect, delay);
      };

      for (const name of AUTHOR_EVENT_NAMES) {
        source.addEventListener(name, (raw) => {
          if (disposed || !(raw instanceof MessageEvent)) return;
          handle(name, parseEvent(raw as MessageEvent<string>));
        });
      }
    };

    connect();

    return () => {
      disposed = true;
      mountedRef.current = false;
      sourceRef.current?.close();
      sourceRef.current = null;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (queueRefreshTimerRef.current !== null) {
        window.clearTimeout(queueRefreshTimerRef.current);
        queueRefreshTimerRef.current = null;
      }
    };
  }, [enabled, queryClient]);

  return { connection, lastEvent, snapshot, progress };
}
