'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Hourglass,
  ImageIcon,
  Loader2,
  MoreHorizontal,
  PenLine,
  Plus,
  RotateCcw,
  Send,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { NOTE_CATEGORIES, type QueueBatchDto, type QueueRowDto } from '@emni/shared';
import {
  dequeueNote,
  errorHint,
  errorMessage,
  getQueuePage,
  getQueueSnapshot,
  isAbortError,
  moveQueueItem,
  postAllQueue,
} from '@/lib/api';
import { queueKeys } from '@/lib/query-keys';
import type { SseConnection } from '@/lib/sse';
import { pluralize } from '@/lib/format';
import { categoryLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableSkeleton,
  DataTableToolbar,
  DataTableTruncate,
  toApiParams,
  useDataTable,
  useDataTableQuery,
} from '@/components/data-table';
import { describeMediaErrorParts } from '@/components/media/media-errors';
import { useSendDeskEvents } from '@/components/send-desk/send-desk-provider';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CategoryBadge, StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { DidNotSend, attachmentNameFor } from './_components/did-not-send';

type MoveTo = 'top' | 'up' | 'down' | 'bottom';

const CONNECTION_LINES: Record<SseConnection, string> = {
  open: 'Listening for news from the desk',
  connecting: 'Finding the desk',
  reconnecting: 'Reconnecting quietly',
  closed: 'Live updates are paused',
};

const MOVE_LINES: Record<MoveTo, string> = {
  top: 'Moved to the front of the line.',
  up: 'Moved up one place.',
  down: 'Moved down one place.',
  bottom: 'Moved to the end of the line.',
};

const baseColumns: ColumnDef<QueueRowDto, unknown>[] = [
  {
    accessorKey: 'position',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Place" />,
    enableSorting: false,
    enableHiding: false,
    size: 64,
    meta: { label: 'Place' },
    cell: ({ row }) => (
      <span
        className={cn(
          'inline-grid size-8 place-items-center rounded-full font-serif text-sm tabular-nums',
          row.original.status === 'PUBLISHING'
            ? 'bg-signal-soft text-signal'
            : 'bg-muted text-foreground/80',
        )}
      >
        {row.original.position}
      </span>
    ),
  },
  {
    accessorKey: 'title',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Note" />,
    enableSorting: false,
    enableHiding: false,
    meta: { label: 'Note' },
    cell: ({ row }) => (
      <DataTableTruncate
        text={row.original.title}
        maxWidth="22rem"
        className="font-serif text-base font-medium"
      />
    ),
  },
  {
    accessorKey: 'category',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Kind" />,
    enableSorting: false,
    meta: {
      label: 'Kind',
      variant: 'multiSelect',
      options: NOTE_CATEGORIES.map((value) => ({ value, label: categoryLabel(value) })),
    },
    cell: ({ row }) => <CategoryBadge category={row.original.category} />,
  },
  {
    accessorKey: 'attachmentCount',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Images" />,
    enableSorting: false,
    meta: { label: 'Images', className: 'whitespace-nowrap' },
    cell: ({ row }) =>
      row.original.attachmentCount > 0 ? (
        <span className="inline-flex items-center gap-1.5 text-sm text-foreground/80">
          <ImageIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
          {pluralize(row.original.attachmentCount, 'image')}
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">None</span>
      ),
  },
  {
    accessorKey: 'status',
    header: ({ column }) => <DataTableColumnHeader column={column} title="State" />,
    enableSorting: false,
    meta: { label: 'State', className: 'whitespace-nowrap' },
    cell: ({ row }) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge status={row.original.status} />
        {row.original.inBatch && row.original.status === 'QUEUED' && (
          <Badge variant="muted" className="gap-1">
            <Send className="size-3" aria-hidden="true" />
            On its way soon
          </Badge>
        )}
      </div>
    ),
  },
];

function moveBounds(row: QueueRowDto, sending: number, used: number) {
  const waiting = row.status === 'QUEUED';
  return {
    canRaise: waiting && (used === 0 || row.position > sending + 1),
    canLower: waiting && (used === 0 || row.position < used),
  };
}

function WaitingRoomTable({
  batch,
  sending,
  used,
  retry,
  retryingId,
}: {
  batch: QueueBatchDto | null;
  sending: number;
  used: number;
  retry: (noteId: string) => void;
  retryingId: string | null;
}) {
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<QueueRowDto | null>(null);

  const query = useDataTableQuery({ columns: baseColumns });
  const list = useQuery({
    queryKey: [...queueKeys.page, query],
    queryFn: ({ signal }) => getQueuePage(toApiParams(query), signal),
    placeholderData: keepPreviousData,
  });

  const refresh = () => {
    // Mutations emit SSE events that refresh the page list. Only the snapshot
    // and notes need an explicit nudge here; never cancel in-flight fetches.
    void queryClient
      .invalidateQueries({ queryKey: queueKeys.snapshot }, { cancelRefetch: false })
      .catch(() => undefined);
    void queryClient
      .invalidateQueries({ queryKey: ['notes'] }, { cancelRefetch: false })
      .catch(() => undefined);
  };

  const moveMutation = useMutation({
    mutationFn: ({ row, to }: { row: QueueRowDto; to: MoveTo }) => moveQueueItem(row.noteId, { to }),
    onSuccess: ({ notice }, { to }) => toast.success(notice?.text ?? MOVE_LINES[to]),
    onError: (error) => {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: refresh,
  });

  const removeMutation = useMutation({
    mutationFn: (row: QueueRowDto) => dequeueNote(row.noteId),
    onSuccess: (notice, row) => {
      setRemoving(null);
      toast.success(notice?.text ?? `“${row.title}” is back with your drafts.`);
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: refresh,
  });

  const movingId = moveMutation.isPending ? moveMutation.variables?.row.noteId : undefined;
  const { mutate: move } = moveMutation;

  const columns = useMemo<ColumnDef<QueueRowDto, unknown>[]>(
    () => [
      ...baseColumns,
      {
        id: 'lastError',
        accessorKey: 'lastErrorCode',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Last try" />,
        enableSorting: false,
        meta: { label: 'Last try' },
        cell: ({ row }) => {
          const code = row.original.lastErrorCode;
          if (!code) return <span className="text-sm text-muted-foreground">All clear</span>;
          const parts = describeMediaErrorParts(code, attachmentNameFor(batch, row.original.noteId));
          const retrying = retryingId === row.original.noteId;
          return (
            <div className="max-w-[18rem] space-y-1">
              <p className="text-xs leading-snug text-signal">
                <span className="font-medium">{parts.title}</span> {parts.reason}
              </p>
              {parts.retryable && !row.original.inBatch && row.original.status === 'QUEUED' && (
                <Button
                  variant="link"
                  className="text-xs"
                  onClick={() => retry(row.original.noteId)}
                  disabled={retrying}
                >
                  <RotateCcw className="mr-1 size-3" aria-hidden="true" />
                  Retry now
                </Button>
              )}
            </div>
          );
        },
      },
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        size: 56,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const note = row.original;
          const { canRaise, canLower } = moveBounds(note, sending, used);
          const sendingNow = note.status === 'PUBLISHING';
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9"
                  aria-label={`Actions for ${note.title}`}
                  disabled={movingId === note.noteId}
                >
                  {movingId === note.noteId ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <MoreHorizontal className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem disabled={!canRaise} onSelect={() => move({ row: note, to: 'top' })}>
                  <ArrowUpToLine className="size-4" aria-hidden="true" />
                  Move to the front
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!canRaise} onSelect={() => move({ row: note, to: 'up' })}>
                  <ArrowUp className="size-4" aria-hidden="true" />
                  Move up one
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!canLower} onSelect={() => move({ row: note, to: 'down' })}>
                  <ArrowDown className="size-4" aria-hidden="true" />
                  Move down one
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!canLower}
                  onSelect={() => move({ row: note, to: 'bottom' })}
                >
                  <ArrowDownToLine className="size-4" aria-hidden="true" />
                  Move to the end
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild disabled={sendingNow}>
                  <Link href={`/dashboard/notes/${note.noteId}/edit`}>
                    <PenLine className="size-4" aria-hidden="true" />
                    Edit
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem disabled={sendingNow} onSelect={() => setRemoving(note)}>
                  <Undo2 className="size-4" aria-hidden="true" />
                  Take out of the waiting room
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [batch, sending, used, retry, retryingId, movingId, move],
  );

  const { table } = useDataTable({
    columns,
    data: list.data?.data ?? [],
    pageInfo: list.data?.pageInfo,
    enableRowSelection: false,
    getRowId: (row) => row.noteId,
  });

  if (list.isError && !list.data) {
    return <QueryError error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending) {
    return <DataTableSkeleton columnCount={7} filterCount={1} />;
  }

  return (
    <>
      <DataTable
        table={table}
        isFetching={list.isFetching}
        noun={['note', 'notes']}
        empty={
          <div className="mx-auto max-w-sm space-y-1.5">
            <Hourglass className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
            <p className="font-serif text-lg font-medium">The waiting room is empty.</p>
            <p className="text-sm text-muted-foreground">
              When a note feels ready, open it and choose Add to the waiting room. It will wait
              here for its turn.
            </p>
          </div>
        }
      >
        <DataTableToolbar table={table} searchPlaceholder="Search waiting notes…" />
      </DataTable>

      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open && !removeMutation.isPending) setRemoving(null);
        }}
        title="Take this note out of line?"
        description={
          removing
            ? `“${removing.title}” goes back to your drafts. Nothing in it changes, and you can add it again any time.`
            : ''
        }
        confirmLabel="Take it out"
        cancelLabel="Keep it waiting"
        pending={removeMutation.isPending}
        onConfirm={() => {
          if (removing) removeMutation.mutate(removing);
        }}
      />
    </>
  );
}

function batchLine(batch: QueueBatchDto | null): string | null {
  if (!batch || !batch.running) return null;
  const finished = batch.done + batch.failed;
  return `Sending now. ${finished} of ${batch.total} ${batch.total === 1 ? 'has' : 'have'} gone out.`;
}

function WaitingRoom() {
  const queryClient = useQueryClient();
  const { connection, batch, retry, retryingId } = useSendDeskEvents();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const snapshotQuery = useQuery({
    queryKey: queueKeys.snapshot,
    queryFn: ({ signal }) => getQueueSnapshot(signal),
  });
  const snapshot = snapshotQuery.data;
  const waiting = snapshot?.waiting ?? 0;
  const sending = snapshot?.sending ?? 0;
  const used = snapshot?.used ?? 0;
  const liveBatch = batch ?? snapshot?.batch ?? null;
  const alreadyPicked = liveBatch?.running ? liveBatch.waiting : 0;
  const readyToSend = Math.max(0, waiting - alreadyPicked);

  const postAll = useMutation({
    mutationFn: () => postAllQueue(),
    onSuccess: ({ notice, result }) => {
      setConfirmOpen(false);
      toast.success(
        notice?.text ??
          (result.added === 1
            ? 'Your note is on its way.'
            : `${result.added} notes are on their way, one at a time.`),
      );
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: () => {
      // Sending emits queue.* SSE events that refresh the page list; the
      // snapshot and notes just need a non-cancelling nudge.
      void queryClient
        .invalidateQueries({ queryKey: queueKeys.snapshot }, { cancelRefetch: false })
        .catch(() => undefined);
      void queryClient
        .invalidateQueries({ queryKey: ['notes'] }, { cancelRefetch: false })
        .catch(() => undefined);
    },
  });

  const status = batchLine(liveBatch);

  return (
    <div>
      <PageHeader
        label="Writing"
        title="Your waiting room."
        description="Finished notes wait here in the order you choose. When you send them, they leave one by one, so the desk stays calm and nothing gets lost on the way."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard/notes/new">
                <Plus className="size-4" aria-hidden="true" />
                New note
              </Link>
            </Button>
            <Button
              onClick={() => setConfirmOpen(true)}
              disabled={readyToSend === 0 || postAll.isPending}
              title={
                readyToSend === 0
                  ? waiting > 0
                    ? 'Everything waiting is already on its way.'
                    : 'Nothing is waiting yet.'
                  : undefined
              }
            >
              {postAll.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              Send all{readyToSend > 0 ? ` (${readyToSend})` : ''}
            </Button>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
          <span className="inline-flex items-center gap-2">
            <span
              className={cn(
                'size-2 rounded-full',
                connection === 'open'
                  ? 'bg-brand'
                  : connection === 'closed'
                    ? 'bg-muted-foreground'
                    : 'animate-soft-pulse bg-signal motion-reduce:animate-none',
              )}
              aria-hidden="true"
            />
            <span className="text-xs text-muted-foreground" aria-live="polite">
              {CONNECTION_LINES[connection]}
            </span>
          </span>
          {snapshotQuery.isPending ? (
            <Skeleton className="h-4 w-40" />
          ) : (
            <span className="text-xs text-muted-foreground">
              {waiting === 0 && sending === 0
                ? 'Nothing waiting'
                : [
                    waiting > 0 ? `${pluralize(waiting, 'note')} waiting` : null,
                    sending > 0
                      ? sending === 1
                        ? 'one on its way'
                        : `${sending} on their way`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
            </span>
          )}
        </div>
        {status && (
          <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground/80">
            <Loader2 className="size-3.5 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />
            {status}
          </span>
        )}
      </div>

      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <WaitingRoomTable
          batch={liveBatch}
          sending={sending}
          used={used}
          retry={retry}
          retryingId={retryingId}
        />
      </Suspense>

      <DidNotSend batch={liveBatch} onRetry={retry} retryingId={retryingId} />

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!postAll.isPending) setConfirmOpen(open);
        }}
        title="Send everything that is waiting?"
        description={
          readyToSend === 1
            ? 'Your note will go out now. You can keep writing while it travels.'
            : `${readyToSend} notes will go out one at a time, in this order. You can keep writing while they travel.`
        }
        confirmLabel="Send them"
        cancelLabel="Not yet"
        pending={postAll.isPending}
        onConfirm={() => postAll.mutate()}
      />
    </div>
  );
}

export default function WaitingRoomPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <WaitingRoom />
    </Suspense>
  );
}
