'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  NoteProgressEvent,
  NoteVisibilityEvent,
  QueueBatchDto,
  QueueBatchEvent,
  QueueSnapshotDto,
  ReviewEvent,
} from '@emni/shared';
import { API_BASE } from './api';

export type SseConnection = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** Query keys the stream keeps fresh. Everything queue related lives under `['queue']`. */
export const queueKeys = {
  all: ['queue'] as const,
  page: ['queue', 'page'] as const,
  snapshot: ['queue', 'snapshot'] as const,
  batch: ['queue', 'batch'] as const,
};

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

    const refreshQueueLists = () => {
      void queryClient.invalidateQueries({ queryKey: queueKeys.page });
      void queryClient.invalidateQueries({ queryKey: queueKeys.snapshot });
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
          void queryClient.invalidateQueries({ queryKey: queueKeys.page });
          emit({ name, data });
          return;
        }
        case 'queue.batch': {
          if (!isQueueBatch(data)) return;
          queryClient.setQueryData<QueueBatchDto | null>(queueKeys.batch, data);
          refreshQueueLists();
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
            refreshQueueLists();
            void queryClient.invalidateQueries({ queryKey: queueKeys.batch });
            void queryClient.invalidateQueries({ queryKey: ['notes'] });
          }
          emit({ name, data });
          return;
        }
        case 'note.reviewed': {
          if (!hasNoteId(data)) return;
          void queryClient.invalidateQueries({ queryKey: ['reviews'] });
          void queryClient.invalidateQueries({ queryKey: ['notes'] });
          void queryClient.invalidateQueries({ queryKey: queueKeys.batch });
          emit({ name, data: data as ReviewEvent });
          return;
        }
        case 'note.hidden':
        case 'note.unhidden': {
          if (!hasNoteId(data)) return;
          void queryClient.invalidateQueries({ queryKey: ['notes'] });
          emit({ name, data: data as NoteVisibilityEvent });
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
    };
  }, [enabled, queryClient]);

  return { connection, lastEvent, snapshot, progress };
}
