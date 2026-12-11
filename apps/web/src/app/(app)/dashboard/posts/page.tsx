'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowUpRight, ImageIcon, ListOrdered, Pencil, Plus } from 'lucide-react';
import {
  NOTE_CATEGORIES,
  NOTE_STATUSES,
  type MyNoteCountsDto,
  type NoteSummaryDto,
} from '@emni/shared';
import { getMyNoteCounts, getMyNotesPage } from '@/lib/api';
import { formatCount, formatDate, formatDateTime, relativeTime } from '@/lib/format';
import { categoryLabel, statusLabel } from '@/lib/labels';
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
import { CategoryBadge, StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { PostCounts, countsSentence } from './_components/post-counts';
import { PostDetailSheet } from './_components/post-detail-sheet';
import { myPostsKeys } from './_lib/keys';

const DEFAULT_SORTING = [{ id: 'updatedAt', desc: true }];

function buildColumns(counts: MyNoteCountsDto | undefined): ColumnDef<NoteSummaryDto, unknown>[] {
  return [
    {
      accessorKey: 'title',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Title" />,
      meta: { label: 'Title' },
      enableHiding: false,
      cell: ({ row }) => (
        <DataTableTruncate
          text={row.original.title}
          maxWidth="22rem"
          className="font-serif text-base font-medium tracking-tight"
        />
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
      cell: ({ row }) => <StatusBadge status={row.original.status} hiddenAt={row.original.hiddenAt} />,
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
      cell: ({ row }) => {
        const note = row.original;
        const canOpen = note.status === 'PUBLISHED' && !note.hiddenAt;
        return (
          <div className="flex items-center justify-end gap-0.5">
            {canOpen && (
              <Button asChild variant="ghost" size="icon-sm" aria-label={`Open ${note.title}`}>
                <Link href={`/notes/${note.id}`}>
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            )}
            <Button asChild variant="ghost" size="icon-sm" aria-label={`Edit ${note.title}`}>
              <Link href={`/dashboard/notes/${note.id}/edit`}>
                <Pencil aria-hidden="true" />
              </Link>
            </Button>
          </div>
        );
      },
    },
  ];
}

function PostsTable() {
  const counts = useQuery({
    queryKey: myPostsKeys.counts,
    queryFn: ({ signal }) => getMyNoteCounts(signal),
    staleTime: 30_000,
  });

  const columns = useMemo(() => buildColumns(counts.data), [counts.data]);
  const query = useDataTableQuery({ columns, defaultSorting: DEFAULT_SORTING });

  const list = useQuery({
    queryKey: myPostsKeys.page(query),
    queryFn: ({ signal }) => getMyNotesPage(toApiParams(query), signal),
    placeholderData: keepPreviousData,
  });

  const { table } = useDataTable({
    columns,
    defaultSorting: DEFAULT_SORTING,
    data: list.data?.data ?? [],
    pageInfo: list.data?.pageInfo,
    enableRowSelection: false,
    getRowId: (row) => row.id,
    initialColumnVisibility: { hidden: false },
  });

  const [selected, setSelected] = useState<NoteSummaryDto | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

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
        <DataTable
          table={table}
          isFetching={list.isFetching}
          noun={['post', 'posts']}
          onRowClick={(note) => {
            setSelected(note);
            setSheetOpen(true);
          }}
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
              {!isFiltered && (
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
          <DataTableToolbar table={table} searchPlaceholder="Search your posts…" />
        </DataTable>
      )}

      <PostDetailSheet note={selected} open={sheetOpen} onOpenChange={setSheetOpen} />
    </>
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
            <Button asChild>
              <Link href="/dashboard/notes/new">
                <Plus aria-hidden="true" />
                New note
              </Link>
            </Button>
          </>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <PostsTable />
      </Suspense>
    </div>
  );
}
