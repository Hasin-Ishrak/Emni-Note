'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { NoteProgressEvent, QueueSnapshotDto } from '@emni/shared';
import { API_BASE } from './api';
import { queryKeys } from './query-keys';

export type SseConnection = 'connecting' | 'open' | 'reconnecting' | 'closed';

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

const EVENT_NAMES = [
  'snapshot',
  'queue.updated',
  'note.publishing',
  'note.published',
  'note.failed',
  'note.reviewed',
  'heartbeat',
] as const;

function parseEvent<T>(event: MessageEvent<string>): T | null {
  if (!event.data) return null;
  try {
    const parsed: unknown = JSON.parse(event.data);
    return parsed as T;
  } catch {
    return null;
  }
}

function isQueueSnapshot(value: unknown): value is QueueSnapshotDto {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { slots?: unknown; used?: unknown; capacity?: unknown };
  return Array.isArray(record.slots) && typeof record.used === 'number' && typeof record.capacity === 'number';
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

/**
 * Subscribes to the author's (or admin's) SSE stream. EventSource cannot send
 * custom headers, so the session and CSRF cookies travel via withCredentials.
 * Reconnects with capped exponential backoff; EventSource's own retry is
 * bypassed so we can surface connection state honestly.
 */
export function useAuthorEvents(enabled = true): AuthorEventsResult {
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState<SseConnection>('connecting');
  const [lastEvent, setLastEvent] = useState<AuthorEvent | null>(null);
  const [snapshot, setSnapshot] = useState<QueueSnapshotDto | null>(null);
  const [progress, setProgress] = useState<Record<string, NoteProgressEvent>>({});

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

    const handleSnapshot = (name: string, data: unknown) => {
      record(name, data);
      if (!isQueueSnapshot(data)) return;
      setSnapshot(data);
      queryClient.setQueryData<QueueSnapshotDto>(queryKeys.queue, data);
    };

    const handleProgress = (name: string, data: unknown) => {
      record(name, data);
      if (!isNoteProgress(data)) return;
      setProgress((current) => ({ ...current, [data.noteId]: data }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.queue });
      if (name === 'note.published' || name === 'note.failed') {
        void queryClient.invalidateQueries({ queryKey: ['notes'] });
        void queryClient.invalidateQueries({ queryKey: queryKeys.auditActions });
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

      for (const name of EVENT_NAMES) {
        source.addEventListener(name, (raw) => {
          if (!(raw instanceof MessageEvent)) return;
          const event = raw as MessageEvent<string>;
          if (name === 'snapshot' || name === 'queue.updated') {
            handleSnapshot(name, parseEvent<unknown>(event));
            return;
          }
          if (name === 'note.publishing' || name === 'note.published' || name === 'note.failed') {
            handleProgress(name, parseEvent<unknown>(event));
            return;
          }
          if (name === 'note.reviewed') {
            record(name, parseEvent<unknown>(event));
            void queryClient.invalidateQueries({ queryKey: ['reviews'] });
            void queryClient.invalidateQueries({ queryKey: ['notes'] });
            void queryClient.invalidateQueries({ queryKey: ['audit'] });
            return;
          }
          record(name, parseEvent<unknown>(event));
          setConnection('open');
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
