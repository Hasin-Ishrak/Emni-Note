'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { NoteProgressEvent, QueueBatchDto } from '@emni/shared';
import { errorHint, errorMessage, getQueueBatch, isAbortError, retryNote } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { READ_ONLY_COPY, canWriteRole } from '@/lib/labels';
import { queueKeys } from '@/lib/query-keys';
import {
  useAuthorEvents,
  type AuthorEvent,
  type AuthorEventPayload,
  type SseConnection,
} from '@/lib/sse';
import { describeMediaErrorParts } from '@/components/media/media-errors';
import { SendDesk } from './send-desk';
import { batchToDeskItems, shouldShowDesk, type DeskDismissal } from './send-desk-batch';

interface SendDeskContextValue {
  /** True when the signed in person can write, so the stream is open. */
  active: boolean;
  connection: SseConnection;
  lastEvent: AuthorEvent | null;
  progress: Record<string, NoteProgressEvent>;
  batch: QueueBatchDto | null;
  /** Sends a failed note again. */
  retry: (noteId: string) => void;
  retryingId: string | null;
}

const SendDeskContext = createContext<SendDeskContextValue | null>(null);

const DISMISS_KEY = 'emni:send-desk:dismissed';

function readDismissal(): DeskDismissal | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeskDismissal>;
    if (typeof parsed.batchId !== 'string') return null;
    return {
      batchId: parsed.batchId,
      running: Boolean(parsed.running),
      finishedAt: typeof parsed.finishedAt === 'string' ? parsed.finishedAt : null,
    };
  } catch {
    return null;
  }
}

function writeDismissal(value: DeskDismissal): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the desk simply stays hidden for this visit.
  }
}

function quoted(title: string | null | undefined): string {
  const clean = title?.trim();
  return clean ? `“${clean}”` : 'Your note';
}

function toastForEvent(
  event: AuthorEventPayload,
  onRetry: (noteId: string) => void,
  readOnly: boolean,
) {
  if (event.name === 'note.failed') {
    const data = event.data;
    const fileName = data.attachment?.name ?? null;
    const parts = describeMediaErrorParts(data.errorCode ?? null, fileName);
    const title = fileName
      ? `${quoted(data.title)} did not send. ${parts.title}`
      : `${quoted(data.title)} did not send.`;
    const retryable = !readOnly && data.retryable !== false && parts.retryable;
    toast.error(title, {
      id: `note-failed-${data.noteId}`,
      description: `${parts.reason} ${parts.hint}`,
      duration: 9000,
      ...(retryable ? { action: { label: 'Retry', onClick: () => onRetry(data.noteId) } } : {}),
    });
    return;
  }
  if (event.name === 'note.hidden') {
    const { title, reason, noteId } = event.data;
    toast(`${quoted(title)} was taken out of view by a moderator.`, {
      id: `note-hidden-${noteId}`,
      description: reason?.trim() ? `Their note to you: ${reason.trim()}` : 'No reason was left.',
      duration: 10000,
    });
    return;
  }
  if (event.name === 'note.unhidden') {
    toast.success(`${quoted(event.data.title)} is back in view.`, {
      id: `note-unhidden-${event.data.noteId}`,
    });
  }
}

/**
 * Owns the writer's live stream for the whole tab and shows the floating send
 * desk while a Post all batch runs. Mount once, inside the auth and query
 * providers; it renders nothing extra for readers or signed out visitors.
 */
export function SendDeskProvider({ children }: { children: ReactNode }) {
  const { user, isBanned } = useAuth();
  const queryClient = useQueryClient();
  const active = Boolean(user && canWriteRole(user.role));
  // Every signed in person listens: a reader can be banned too, and the ban
  // and unban arrive on this stream. The send desk itself is for writers only.
  const listening = Boolean(user);

  const [open, setOpen] = useState(false);
  // Read once on the client; the desk never renders on the server, so this cannot mismatch.
  const [dismissal, setDismissal] = useState<DeskDismissal | null>(readDismissal);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const retryMutation = useMutation({
    mutationFn: (noteId: string) => retryNote(noteId),
    onMutate: (noteId) => setRetryingId(noteId),
    onSuccess: ({ notice }) => {
      toast.success(notice?.text ?? 'Sent back to the desk. It will go out in its turn.');
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: () => {
      setRetryingId(null);
      // The stream emits note.* events for the retry; keep the snapshot and notes
      // in sync without cancelling in-flight list fetches.
      void queryClient
        .invalidateQueries({ queryKey: queueKeys.snapshot }, { cancelRefetch: false })
        .catch(() => undefined);
      void queryClient
        .invalidateQueries({ queryKey: ['notes'] }, { cancelRefetch: false })
        .catch(() => undefined);
    },
  });

  const { mutate: mutateRetry } = retryMutation;
  const retry = useCallback(
    (noteId: string) => {
      if (isBanned) {
        toast(READ_ONLY_COPY.write, { id: 'read-only-retry' });
        return;
      }
      mutateRetry(noteId);
    },
    [mutateRetry, isBanned],
  );

  const onEvent = useCallback(
    (event: AuthorEventPayload) => toastForEvent(event, retry, isBanned),
    [retry, isBanned],
  );

  const events = useAuthorEvents(listening, { onEvent });

  const batchQuery = useQuery({
    queryKey: queueKeys.batch,
    queryFn: ({ signal }) => getQueueBatch(signal),
    enabled: active,
    staleTime: 60_000,
  });

  const batch = active ? (batchQuery.data ?? null) : null;

  const items = useMemo(
    () => (batch ? batchToDeskItems(batch, events.progress) : []),
    [batch, events.progress],
  );

  const visible = batch !== null && items.length > 0 && shouldShowDesk(batch, dismissal);

  const dismiss = useCallback(() => {
    if (!batch) return;
    const next: DeskDismissal = {
      batchId: batch.batchId,
      running: batch.running,
      finishedAt: batch.finishedAt,
    };
    setDismissal(next);
    writeDismissal(next);
    setOpen(false);
  }, [batch]);

  const value = useMemo<SendDeskContextValue>(
    () => ({
      active,
      connection: active ? events.connection : 'closed',
      lastEvent: events.lastEvent,
      progress: events.progress,
      batch,
      retry,
      retryingId,
    }),
    [active, events.connection, events.lastEvent, events.progress, batch, retry, retryingId],
  );

  return (
    <SendDeskContext.Provider value={value}>
      {children}
      {visible && (
        <SendDesk
          items={items}
          open={open}
          onOpenChange={setOpen}
          onRetry={retry}
          onDismiss={dismiss}
          readOnly={isBanned}
        />
      )}
    </SendDeskContext.Provider>
  );
}

const FALLBACK: SendDeskContextValue = {
  active: false,
  connection: 'closed',
  lastEvent: null,
  progress: {},
  batch: null,
  retry: () => undefined,
  retryingId: null,
};

/** The shared live stream and current batch. Safe to call outside the provider. */
export function useSendDeskEvents(): SendDeskContextValue {
  return useContext(SendDeskContext) ?? FALLBACK;
}
