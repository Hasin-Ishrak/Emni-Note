'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ListOrdered,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  type NoteStatus,
  type QueueSlotDto,
  type QueueSnapshotDto,
} from '@emni/shared';
import {
  dequeueNote,
  errorMessage,
  getQueue,
  isAbortError,
  postAllQueue,
  reorderQueue,
} from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { useAuthorEvents } from '@/lib/sse';
import { formatCount, relativeTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { StatusBadge, noteStatusLabel } from '@/components/status-badge';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';

interface SnapshotContext {
  previous?: QueueSnapshotDto;
}

const EMPTY_SLOT = (position: number): QueueSlotDto => ({
  position,
  noteId: null,
  title: null,
  status: null,
  category: null,
});

function normalizeSlots(snapshot: QueueSnapshotDto): QueueSlotDto[] {
  const capacity = snapshot.capacity > 0 ? snapshot.capacity : 10;
  const byPosition = new Map(snapshot.slots.map((slot) => [slot.position, slot]));
  return Array.from({ length: capacity }, (_, index) => byPosition.get(index + 1) ?? EMPTY_SLOT(index + 1));
}

function reorderSnapshot(snapshot: QueueSnapshotDto, ids: string[]): QueueSnapshotDto {
  const capacity = snapshot.capacity > 0 ? snapshot.capacity : 10;
  const byId = new Map(
    snapshot.slots
      .filter((slot): slot is QueueSlotDto & { noteId: string } => Boolean(slot.noteId))
      .map((slot) => [slot.noteId, slot]),
  );
  const ordered = ids
    .map((id) => byId.get(id))
    .filter((slot): slot is QueueSlotDto & { noteId: string } => Boolean(slot));
  const slots = Array.from({ length: capacity }, (_, index) => {
    const slot = ordered[index];
    return slot ? { ...slot, position: index + 1 } : EMPTY_SLOT(index + 1);
  });
  return { slots, used: ordered.length, capacity };
}

function segmentProgress(value: number): number {
  const normalized = value <= 1 ? value * 100 : value;
  return Math.min(100, Math.max(0, Math.round(normalized)));
}

export default function QueuePage() {
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion() ?? false;
  const events = useAuthorEvents();

  const queueQuery = useQuery({
    queryKey: queryKeys.queue,
    queryFn: ({ signal }) => getQueue(signal),
    placeholderData: keepPreviousData,
  });

  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [sessionIds, setSessionIds] = useState<Set<string>>(new Set());

  const snapshot = queueQuery.data;
  const slots = useMemo(() => (snapshot ? normalizeSlots(snapshot) : []), [snapshot]);

  const TERMINAL_STATUSES = useMemo(
    () => new Set<NoteStatus>(['PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'FAILED']),
    [],
  );

  // Track every note that took part in this page session, so the session counter
  // survives the slot being released and the queue refetch coming back empty.
  useEffect(() => {
    if (!snapshot) return;
    setSessionIds((current) => {
      const next = new Set(current);
      let changed = false;
      for (const slot of snapshot.slots) {
        if (slot.noteId && !next.has(slot.noteId)) {
          next.add(slot.noteId);
          changed = true;
        }
      }
      for (const [noteId, event] of Object.entries(events.progress)) {
        if (!next.has(noteId) && event.status !== 'QUEUED') {
          next.add(noteId);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [snapshot, events.progress]);

  const completedCount = useMemo(
    () =>
      Array.from(sessionIds).filter((noteId) => {
        const event = events.progress[noteId];
        return event ? TERMINAL_STATUSES.has(event.status) : false;
      }).length,
    [sessionIds, events.progress, TERMINAL_STATUSES],
  );

  const visibleSlots = slots.filter((slot) => slot.noteId && !hidden.has(slot.noteId));
  const visibleUsed = visibleSlots.length;
  const total = Math.max(sessionIds.size, completedCount + visibleUsed);
  const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0;
  const capacity = snapshot?.capacity ?? 10;
  const used = snapshot?.used ?? 0;
  const isFull = used >= capacity;
  const queuedCount = slots.filter((slot) => {
    if (!slot.noteId || hidden.has(slot.noteId)) return false;
    const status = events.progress[slot.noteId]?.status ?? slot.status;
    return status === 'QUEUED';
  }).length;
  const anyPublishing = slots.some((slot) => {
    if (!slot.noteId) return false;
    const status = events.progress[slot.noteId]?.status ?? slot.status;
    return status === 'PUBLISHING';
  });

  useEffect(() => {
    const event = events.lastEvent;
    if (!event) return;
    if (event.name !== 'note.published' && event.name !== 'note.failed') return;
    const data = event.data as { noteId?: unknown } | null;
    if (!data || typeof data.noteId !== 'string') return;
    const noteId = data.noteId;
    setHidden((current) => {
      if (current.has(noteId)) return current;
      const next = new Set(current);
      next.add(noteId);
      return next;
    });
  }, [events.lastEvent]);

  useEffect(() => {
    if (!snapshot) return;
    const live = new Set(
      snapshot.slots
        .map((slot) => slot.noteId)
        .filter((id): id is string => typeof id === 'string'),
    );
    setHidden((current) => {
      const next = new Set(Array.from(current).filter((id) => live.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [snapshot]);

  const dequeueMutation = useMutation({
    mutationFn: (noteId: string) => dequeueNote(noteId),
    onMutate: (noteId) => {
      void queryClient.cancelQueries(
        { queryKey: queryKeys.queue },
        { revert: false, silent: true },
      );
      const previous = queryClient.getQueryData<QueueSnapshotDto>(queryKeys.queue);
      if (previous) {
        queryClient.setQueryData<QueueSnapshotDto>(queryKeys.queue, {
          ...previous,
          used: Math.max(0, previous.used - 1),
          slots: previous.slots.map((slot) =>
            slot.noteId === noteId ? EMPTY_SLOT(slot.position) : slot,
          ),
        });
      }
      return { previous } satisfies SnapshotContext;
    },
    onError: (error, _noteId, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.queue, context.previous);
      if (isAbortError(error)) return;
      toast.error(errorMessage(error));
    },
    onSuccess: (notice) => {
      toast.success(notice?.text ?? 'Note removed from the queue.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.queue });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (ids: string[]) => reorderQueue(ids),
    onMutate: (ids) => {
      void queryClient.cancelQueries(
        { queryKey: queryKeys.queue },
        { revert: false, silent: true },
      );
      const previous = queryClient.getQueryData<QueueSnapshotDto>(queryKeys.queue);
      if (previous) queryClient.setQueryData(queryKeys.queue, reorderSnapshot(previous, ids));
      return { previous } satisfies SnapshotContext;
    },
    onError: (error, _ids, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.queue, context.previous);
      if (isAbortError(error)) return;
      toast.error(errorMessage(error));
    },
    onSuccess: (notice) => {
      toast.success(notice?.text ?? 'Queue order updated.');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.queue });
    },
  });

  const postAllMutation = useMutation({
    mutationFn: () => postAllQueue(),
    onMutate: () => {
      void queryClient.cancelQueries(
        { queryKey: queryKeys.queue },
        { revert: false, silent: true },
      );
      const previous = queryClient.getQueryData<QueueSnapshotDto>(queryKeys.queue);
      if (previous) {
        queryClient.setQueryData<QueueSnapshotDto>(queryKeys.queue, {
          ...previous,
          slots: previous.slots.map((slot) =>
            slot.noteId && slot.status === 'QUEUED'
              ? { ...slot, status: 'PUBLISHING' as NoteStatus }
              : slot,
          ),
        });
      }
      return { previous } satisfies SnapshotContext;
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.queue, context.previous);
      if (isAbortError(error)) return;
      toast.error(errorMessage(error));
    },
    onSuccess: (notice) => {
      toast.success(notice?.text ?? 'Publishing started. Watch the slots fill.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.queue });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
    },
  });

  const move = (noteId: string, direction: -1 | 1) => {
    if (anyPublishing) return;
    const filled = slots
      .filter((slot) => slot.noteId)
      .sort((a, b) => a.position - b.position);
    const index = filled.findIndex((slot) => slot.noteId === noteId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= filled.length) return;
    const ids = filled.map((slot) => slot.noteId as string);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    reorderMutation.mutate(ids);
  };

  const connectionLabel =
    events.connection === 'open'
      ? 'Live updates on'
      : events.connection === 'reconnecting'
        ? 'Reconnecting…'
        : events.connection === 'connecting'
          ? 'Connecting…'
          : 'Live updates paused';

  if (queueQuery.isError && !queueQuery.data) {
    return (
      <div>
        <PageHeader
          label="Publishing"
          title="The queue."
          description="Watch each note move from waiting to published."
        />
        <QueryError error={queueQuery.error} onRetry={() => void queueQuery.refetch()} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        label="Publishing"
        title="The queue."
        description="Watch each note move from waiting to published."
        actions={
          <>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void queueQuery.refetch()}
              aria-label="Refresh queue"
              disabled={queueQuery.isFetching}
            >
              <RefreshCw
                className={cn('size-4', queueQuery.isFetching && 'animate-spin')}
                aria-hidden="true"
              />
            </Button>
            <Button
              onClick={() => postAllMutation.mutate()}
              disabled={queuedCount === 0 || postAllMutation.isPending}
            >
              {postAllMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              Post all{queuedCount > 0 ? ` (${queuedCount})` : ''}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-3">
        <div className="flex items-center gap-4 text-sm">
          <span className="inline-flex items-center gap-2">
            <span
              className={cn(
                'size-2 rounded-full',
                events.connection === 'open'
                  ? 'bg-brand'
                  : events.connection === 'connecting' || events.connection === 'reconnecting'
                    ? 'animate-soft-pulse bg-signal'
                    : 'bg-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {connectionLabel}
            </span>
          </span>
          <span className="tabular text-xs text-muted-foreground">
            {used} of {capacity} slots used
          </span>
        </div>
        {events.lastEvent && (
          <span className="text-2xs text-muted-foreground">
            Last update {relativeTime(events.lastEvent.receivedAt)}
          </span>
        )}
      </div>

      {isFull && (
        <div
          role="status"
          className="mt-5 flex flex-col gap-1 rounded-sm border border-signal/40 bg-signal-soft/60 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <p>
            <span className="font-medium">Queue full. 10 of 10.</span>{' '}
            Publishing or removing a note frees a slot before another can be added.
          </p>
          <Link
            href="/dashboard"
            className="shrink-0 text-xs font-medium text-brand underline underline-offset-4"
          >
            Review your notes
          </Link>
        </div>
      )}

      <section aria-labelledby="slots-title" className="mt-7">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="slots-title" className="font-serif text-2xl font-medium tracking-tight">
            Ten slots
          </h2>
          <p className="text-xs text-muted-foreground">Left to right, in publishing order.</p>
        </div>

        <div className="mt-3 rounded-md border border-border bg-card p-2 sm:p-3">
          {queueQuery.isPending ? (
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10" aria-hidden="true">
              {Array.from({ length: 10 }).map((_, index) => (
                <Skeleton key={index} className="h-24 rounded-sm" />
              ))}
            </div>
          ) : (
            <div
              role="list"
              aria-label={`${capacity} publishing slots`}
              className="grid grid-cols-5 gap-1.5 sm:grid-cols-10"
            >
              {slots.map((slot) => {
                const noteId = slot.noteId;
                const isHidden = noteId ? hidden.has(noteId) : false;
                const progressEvent = noteId ? events.progress[noteId] : undefined;
                const status = progressEvent?.status ?? slot.status;
                const occupied = Boolean(noteId) && !isHidden;
                const pct = progressEvent ? segmentProgress(progressEvent.progress) : 0;

                return (
                  <div
                    key={slot.position}
                    role="listitem"
                    aria-label={
                      occupied
                        ? `Slot ${slot.position}: ${slot.title ?? 'Untitled'}, ${status ? noteStatusLabel(status) : 'queued'}`
                        : `Slot ${slot.position}: empty`
                    }
                    className={cn(
                      'relative h-24 overflow-hidden rounded-sm border transition-colors',
                      occupied
                        ? 'border-brand/35 bg-brand-soft/50'
                        : 'border-dashed border-border bg-background/40',
                      occupied && status === 'PUBLISHING' && 'shimmer-track border-signal/45',
                    )}
                  >
                    <div className="absolute inset-0 flex flex-col justify-between p-2">
                      <span className="text-2xs tabular text-muted-foreground">
                        {String(slot.position).padStart(2, '0')}
                      </span>
                      {!occupied && (
                        <span className="text-2xs text-muted-foreground/50">open</span>
                      )}
                    </div>

                    <AnimatePresence initial={false}>
                      {occupied && noteId && (
                        <motion.div
                          key={noteId}
                          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
                          animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                          exit={
                            reduceMotion
                              ? { opacity: 0 }
                              : { opacity: 0, y: -12, scale: 0.86, transition: { type: 'spring', stiffness: 420, damping: 30 } }
                          }
                          transition={
                            reduceMotion
                              ? { duration: 0.15 }
                              : { type: 'spring', stiffness: 380, damping: 30 }
                          }
                          className="absolute inset-0 flex flex-col justify-between p-2"
                        >
                          <span className="text-2xs tabular text-brand">
                            {String(slot.position).padStart(2, '0')}
                          </span>
                          <span className="line-clamp-2 text-2xs font-medium leading-tight text-foreground">
                            {slot.title ?? 'Untitled'}
                          </span>
                          <span className="flex items-center justify-between gap-1">
                            <span className="truncate text-[0.625rem] text-muted-foreground">
                              {status ? noteStatusLabel(status) : 'Queued'}
                            </span>
                            {status === 'PUBLISHING' && (
                              <span className="text-[0.625rem] tabular text-signal">{pct}%</span>
                            )}
                          </span>
                          {status === 'PUBLISHING' && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 bottom-0 h-0.5 bg-brand transition-[width] duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {isHidden && (
                      <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-card/85 text-2xs text-muted-foreground">
                        <CheckCircle2 className="size-4 text-brand" aria-hidden="true" />
                        released
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="tabular">{formatCount(completedCount)}</span> of{' '}
              <span className="tabular">{formatCount(total)}</span> released this session
            </div>
            <Progress
              value={percent}
              label="Session publishing progress"
              className="sm:max-w-xs"
              showValue
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="queue-list-title" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="queue-list-title" className="font-serif text-2xl font-medium tracking-tight">
              In line
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Move a note up or down to change what publishes first. Order changes are saved
              immediately.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">
              <Plus className="size-4" aria-hidden="true" />
              Find a note to queue
            </Link>
          </Button>
        </div>

        {queueQuery.isPending ? (
          <div className="mt-4 space-y-2" aria-hidden="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-full" />
            ))}
          </div>
        ) : visibleSlots.length === 0 ? (
          <EmptyState
            icon={ListOrdered}
            title="The queue is clear."
            description="Nothing is waiting to publish. Queue a draft from your dashboard and it will take the next open slot."
            className="mt-4"
            action={
              <Button asChild>
                <Link href="/dashboard/notes/new">
                  Write a note
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            }
          />
        ) : (
          <ol className="mt-4 divide-y divide-border border-y border-border">
            <AnimatePresence initial={false}>
              {visibleSlots
                .slice()
                .sort((a, b) => a.position - b.position)
                .map((slot, index) => {
                  const noteId = slot.noteId as string;
                  const progressEvent = events.progress[noteId];
                  const status = progressEvent?.status ?? slot.status ?? 'QUEUED';
                  const pct = progressEvent ? segmentProgress(progressEvent.progress) : 0;
                  const reorderDisabled =
                    reorderMutation.isPending || anyPublishing || hidden.size > 0;
                  return (
                    <motion.li
                      key={noteId}
                      layout={!reduceMotion}
                      initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
                      transition={reduceMotion ? { duration: 0.12 } : { type: 'spring', stiffness: 420, damping: 34 }}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="w-8 shrink-0 font-serif text-2xl tabular text-muted-foreground">
                          {String(slot.position).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/dashboard/notes/${noteId}/edit`}
                              className="truncate font-serif text-lg font-medium tracking-tight underline-offset-4 hover:text-brand hover:underline"
                            >
                              {slot.title ?? 'Untitled'}
                            </Link>
                            <StatusBadge status={status} />
                          </div>
                          {status === 'PUBLISHING' ? (
                            <div className="mt-2 flex items-center gap-2">
                              <Progress
                                value={pct}
                                label={`Publishing progress for ${slot.title ?? 'note'}`}
                                className="max-w-xs"
                              />
                              <span className="text-2xs tabular text-muted-foreground">{pct}%</span>
                            </div>
                          ) : (
                            <p className="mt-1 text-2xs text-muted-foreground">
                              {slot.category === 'DAILY' ? 'Daily note' : 'Long-term'} · position{' '}
                              {slot.position} of {capacity}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 pl-11 sm:pl-0">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => move(noteId, -1)}
                          disabled={index === 0 || reorderDisabled}
                          aria-label={`Move ${slot.title ?? 'note'} up`}
                          title={
                            anyPublishing
                              ? 'Wait for publishing to finish before reordering.'
                              : 'Move up'
                          }
                        >
                          <ArrowUp className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => move(noteId, 1)}
                          disabled={index === visibleSlots.length - 1 || reorderDisabled}
                          aria-label={`Move ${slot.title ?? 'note'} down`}
                          title={
                            anyPublishing
                              ? 'Wait for publishing to finish before reordering.'
                              : 'Move down'
                          }
                        >
                          <ArrowDown className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => dequeueMutation.mutate(noteId)}
                          disabled={
                            status === 'PUBLISHING' || dequeueMutation.isPending || hidden.size > 0
                          }
                          aria-label={`Remove ${slot.title ?? 'note'} from the queue`}
                          title={
                            status === 'PUBLISHING'
                              ? 'A publishing note cannot be removed.'
                              : 'Remove from queue'
                          }
                        >
                          <X className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </motion.li>
                  );
                })}
            </AnimatePresence>
          </ol>
        )}
      </section>

      <p className="mt-8 border-t border-border pt-4 text-2xs leading-relaxed text-muted-foreground">
        Notes leave their slot when they publish, are declined, or fail. The progress strip follows
        the notes currently in motion.
      </p>
    </div>
  );
}
