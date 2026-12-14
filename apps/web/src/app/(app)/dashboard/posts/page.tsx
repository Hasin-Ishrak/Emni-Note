'use client';

import { Suspense, useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ImageIcon, ListOrdered, Plus } from 'lucide-react';
import {
  NOTE_CATEGORIES,
  NOTE_STATUSES,
  type MyNoteCountsDto,
  type NoteSummaryDto,
} from '@emni/shared';
import { getMyNoteCounts, getMyNotesPage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCount, formatDate, formatDateTime, relativeTime } from '@/lib/format';
import { READ_ONLY_COPY, categoryLabel, statusLabel } from '@/lib/labels';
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
import { describeMediaError, describeMediaErrorParts } from '@/components/media/media-errors';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { WhyDisabled } from '@/components/account/why-disabled';
import { RowReveal, TableTotal } from '@/components/moderation/table-motion';
import { CategoryBadge, StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { NoteStateLine } from './_components/note-lock';
import { NoteRowActions } from './_components/note-row-actions';
import { PostCounts, countsSentence } from './_components/post-counts';
import { PostDetailSheet } from './_components/post-detail-sheet';
import { useNoteLifecycle, type NoteLifecycleHandlers } from './_components/use-note-lifecycle';
import { myPostsKeys } from './_lib/keys';
import { noteActions } from './_lib/note-actions';

const DEFAULT_SORTING = [{ id: 'updatedAt', desc: true }];

interface RowContext {
  counts: MyNoteCountsDto | undefined;
  banned: boolean;
  handlers: NoteLifecycleHandlers;
  onView: (noteId: string) => void;
  busyId: string | null;
}

function buildColumns({
  counts,
  banned,
  handlers,
  onView,
  busyId,
}: RowContext): ColumnDef<NoteSummaryDto, unknown>[] {
  return [
    {
      accessorKey: 'title',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Title" />,
      meta: { label: 'Title' },
      enableHiding: false,
      cell: ({ row }) => (
        <div className="min-w-0 space-y-1">
          <DataTableTruncate
            text={row.original.title}
            maxWidth="22rem"
            className="font-serif text-base font-medium tracking-tight"
          />
          <NoteStateLine actions={noteActions(row.original, { banned })} />
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      meta: {
        label: 'Status',
        variant: 'multiSelect',
        options: NOTE_STATUSES.map((value) => ({
          value,
          label: statusLabel(value),
          count: counts?.byStatus[value],
        })),
        className: 'w-[9.5rem]',
      },
      cell: ({ row }) => (
        <StatusBadge status={row.original.status} hiddenAt={row.original.hiddenAt} />
      ),
    },
    {
      accessorKey: 'category',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Kind" />,
      enableSorting: false,
      meta: {
        label: 'Kind',
        variant: 'select',
        options: NOTE_CATEGORIES.map((value) => ({ value, label: categoryLabel(value) })),
      },
      cell: ({ row }) => <CategoryBadge category={row.original.category} />,
    },
    {
      id: 'hidden',
      accessorFn: (note) => (note.hiddenAt ? 'true' : 'false'),
      header: () => <span>Visibility</span>,
      enableSorting: false,
      enableHiding: false,
      meta: {
        label: 'Visibility',
        variant: 'select',
        options: [
          { value: 'false', label: 'In view' },
          { value: 'true', label: 'Hidden', count: counts?.hidden },
        ],
      },
      cell: () => null,
    },
    {
      accessorKey: 'attachmentCount',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Images" />,
      enableSorting: false,
      meta: { label: 'Images', className: 'hidden md:table-cell w-[5.5rem]' },
      cell: ({ row }) => {
        const count = row.original.attachmentCount;
        return count > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-sm tabular">
            <ImageIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            {formatCount(count)}
            <span className="sr-only">{count === 1 ? 'image' : 'images'}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">None</span>
        );
      },
    },
    {
      accessorKey: 'lastErrorCode',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Last problem" />,
      enableSorting: false,
      meta: { label: 'Last problem', className: 'hidden lg:table-cell' },
      cell: ({ row }) => {
        const code = row.original.lastErrorCode;
        if (!code) return <span className="text-xs text-muted-foreground">None</span>;
        const parts = describeMediaErrorParts(code, null);
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="block max-w-[15rem] truncate text-xs text-destructive">
                {parts.reason}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" align="start" className="max-w-xs">
              {describeMediaError(code, null)}
            </TooltipContent>
          </Tooltip>
        );
      },
    },
    {
      accessorKey: 'publishedAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Went live" />,
      meta: { label: 'Went live', className: 'hidden xl:table-cell whitespace-nowrap' },
      cell: ({ row }) =>
        row.original.publishedAt ? (
          <time
            dateTime={row.original.publishedAt}
            title={formatDateTime(row.original.publishedAt)}
            className="text-xs text-muted-foreground"
          >
            {formatDate(row.original.publishedAt)}
          </time>
        ) : (
          <span className="text-xs text-muted-foreground">Not yet</span>
        ),
    },
    {
      accessorKey: 'updatedAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Updated" />,
      meta: { label: 'Updated', className: 'whitespace-nowrap' },
      cell: ({ row }) => (
        <time
          dateTime={row.original.updatedAt}
          title={formatDateTime(row.original.updatedAt)}
          className="text-xs text-muted-foreground"
        >
          {relativeTime(row.original.updatedAt)}
        </time>
      ),
    },
    {
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-[6.5rem] text-right' },
      cell: ({ row }) => (
        <NoteRowActions
          note={row.original}
          actions={noteActions(row.original, { banned })}
          handlers={handlers}
          onView={onView}
          busy={busyId === row.original.id}
        />
      ),
    },
  ];
}

function PostsTable() {
  const { isBanned } = useAuth();
  const counts = useQuery({
    queryKey: myPostsKeys.counts,
    queryFn: ({ signal }) => getMyNoteCounts(signal),
    staleTime: 30_000,
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<NoteSummaryDto | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const lifecycle = useNoteLifecycle({
    onDeleted: (noteId) => {
      if (noteId === selectedId) setSheetOpen(false);
    },
  });
  const { handlers, busy } = lifecycle;
  const busyId = busy.queueId ?? busy.duplicateId;

  const rowsRef = useMemo(() => ({ current: [] as NoteSummaryDto[] }), []);
  const openSheet = useCallback(
    (noteId: string) => {
      setSelectedId(noteId);
      setSelected(rowsRef.current.find((row) => row.id === noteId) ?? null);
      setSheetOpen(true);
    },
    [rowsRef],
  );

  const columns = useMemo(
    () =>
      buildColumns({ counts: counts.data, banned: isBanned, handlers, onView: openSheet, busyId }),
    [counts.data, isBanned, handlers, openSheet, busyId],
  );
  const query = useDataTableQuery({ columns, defaultSorting: DEFAULT_SORTING });

  const list = useQuery({
    queryKey: myPostsKeys.page(query),
    queryFn: ({ signal }) => getMyNotesPage(toApiParams(query), signal),
    placeholderData: keepPreviousData,
  });
  const rows = useMemo(() => list.data?.data ?? [], [list.data]);
  rowsRef.current = rows;

  const { table } = useDataTable({
    columns,
    defaultSorting: DEFAULT_SORTING,
    data: rows,
    pageInfo: list.data?.pageInfo,
    enableRowSelection: false,
    getRowId: (row) => row.id,
    initialColumnVisibility: { hidden: false },
  });

  const statusFilter = query.filters.status;
  const activeStatuses = Array.isArray(statusFilter)
    ? statusFilter
    : statusFilter
      ? [statusFilter]
      : [];
  const isFiltered = Object.keys(query.filters).length > 0 || query.q.length > 0;

  return (
    <>
      <div className="mb-6 space-y-2">
        <PostCounts
          counts={counts.data}
          activeStatuses={activeStatuses}
          hiddenActive={query.filters.hidden === 'true'}
        />
        {counts.data && <p className="sr-only">{countsSentence(counts.data)}.</p>}
      </div>

      {list.isError && !list.data ? (
        <QueryError error={list.error} onRetry={() => void list.refetch()} />
      ) : list.isPending ? (
        <DataTableSkeleton columnCount={7} filterCount={3} />
      ) : (
        <RowReveal rowsKey={rows.map((row) => row.id).join()}>
          <DataTable
            table={table}
            isFetching={list.isFetching}
            noun={['post', 'posts']}
            onRowClick={(note) => openSheet(note.id)}
            empty={
              <div className="mx-auto max-w-sm space-y-2">
                <p className="font-serif text-lg font-medium">
                  {isFiltered ? 'Nothing matches, yet.' : 'A clean page, waiting.'}
                </p>
                <p className="text-sm text-muted-foreground">
                  {isFiltered
                    ? 'Try a softer search, or clear the filters to see every post.'
                    : 'Everything you write will be kept here, from first draft to live.'}
                </p>
                {!isFiltered && !isBanned && (
                  <Button asChild size="sm" className="mt-2">
                    <Link href="/dashboard/notes/new">
                      <Plus aria-hidden="true" />
                      Write your first note
                    </Link>
                  </Button>
                )}
              </div>
            }
          >
            <DataTableToolbar table={table} searchPlaceholder="Search your posts…">
              <TableTotal total={list.data?.pageInfo.total} noun={['post', 'posts']} />
            </DataTableToolbar>
          </DataTable>
        </RowReveal>
      )}

      <PostDetailSheet
        noteId={selectedId}
        initial={selected}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        handlers={handlers}
        busy={busy}
      />
      {lifecycle.dialogs}
    </>
  );
}

function NewNoteButton() {
  const { isBanned } = useAuth();
  return (
    <WhyDisabled reason={isBanned ? READ_ONLY_COPY.write : null}>
      <Button asChild disabled={isBanned}>
        <Link href="/dashboard/notes/new" tabIndex={isBanned ? -1 : undefined}>
          <Plus aria-hidden="true" />
          New note
        </Link>
      </Button>
    </WhyDisabled>
  );
}

export default function MyPostsPage() {
  return (
    <div>
      <PageHeader
        label="Your desk"
        title="My posts."
        description="Every note you have written, with where it stands and how each send went. Open a row for its full story."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard/queue">
                <ListOrdered aria-hidden="true" />
                Waiting room
              </Link>
            </Button>
            <NewNoteButton />
          </>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <PostsTable />
      </Suspense>
    </div>
  );
}
