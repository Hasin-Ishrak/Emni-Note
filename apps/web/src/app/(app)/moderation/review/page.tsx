'use client';

import { Suspense, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { BookOpenText, ClipboardCheck, Eye } from 'lucide-react';
import { NOTE_CATEGORIES, type NoteSummaryDto } from '@emni/shared';
import { getModerationPending } from '@/lib/api';
import { formatDateTime, relativeTime } from '@/lib/format';
import { categoryLabel } from '@/lib/labels';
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
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { RowReveal, TableTotal } from '@/components/moderation/table-motion';
import { CategoryBadge, InReviewBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ReviewSheet } from '../_components/review-sheet';

const DEFAULT_SORTING = [{ id: 'updatedAt', desc: false }];

const columns: ColumnDef<NoteSummaryDto, unknown>[] = [
  {
    accessorKey: 'title',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Note" />,
    meta: { label: 'Note' },
    enableHiding: false,
    cell: ({ row }) => (
      <div className="min-w-0 space-y-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <DataTableTruncate
            text={row.original.title}
            maxWidth="22rem"
            className="font-serif text-base font-medium"
          />
          {row.original.reviewStartedAt && <InReviewBadge className="shrink-0" />}
        </div>
        <DataTableTruncate
          text={row.original.excerpt}
          maxWidth="26rem"
          className="text-xs text-muted-foreground"
          fallback="No excerpt"
        />
      </div>
    ),
  },
  {
    id: 'author',
    accessorFn: (note) => note.author.name,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Writer" />,
    enableSorting: false,
    meta: { label: 'Writer' },
    cell: ({ row }) => <DataTableTruncate text={row.original.author.name} maxWidth="12rem" />,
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
    accessorKey: 'updatedAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Waiting since" />,
    meta: { label: 'Waiting since', className: 'whitespace-nowrap' },
    cell: ({ row }) => (
      <time
        dateTime={row.original.updatedAt}
        title={formatDateTime(row.original.updatedAt)}
        className="text-sm text-muted-foreground"
      >
        {relativeTime(row.original.updatedAt)}
      </time>
    ),
  },
  {
    accessorKey: 'createdAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Written" />,
    meta: { label: 'Written', className: 'whitespace-nowrap' },
    cell: ({ row }) => (
      <time dateTime={row.original.createdAt} className="text-sm text-muted-foreground">
        {formatDateTime(row.original.createdAt)}
      </time>
    ),
  },
];

function PendingTable() {
  const [selected, setSelected] = useState<NoteSummaryDto | null>(null);

  const query = useDataTableQuery({ columns, defaultSorting: DEFAULT_SORTING });
  const list = useQuery({
    queryKey: ['moderation', 'pending', query],
    queryFn: ({ signal }) => getModerationPending(toApiParams(query), signal),
    placeholderData: keepPreviousData,
    // Another moderator may open a note at any moment: keep the "Being reviewed" badges fresh.
    refetchInterval: 30_000,
  });
  const rows = list.data?.data ?? [];

  const columnsWithAction = useMemo<ColumnDef<NoteSummaryDto, unknown>[]>(
    () => [
      ...columns,
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelected(row.original)}
            aria-label={`Read ${row.original.title}`}
          >
            {row.original.reviewStartedAt ? (
              <Eye className="size-4" aria-hidden="true" />
            ) : (
              <BookOpenText className="size-4" aria-hidden="true" />
            )}
            {row.original.reviewStartedAt ? 'Read along' : 'Read'}
          </Button>
        ),
      },
    ],
    [],
  );

  const { table } = useDataTable({
    columns: columnsWithAction,
    defaultSorting: DEFAULT_SORTING,
    data: rows,
    pageInfo: list.data?.pageInfo,
    enableRowSelection: false,
    getRowId: (row) => row.id,
  });

  if (list.isError && !list.data) {
    return <QueryError error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending) {
    return <DataTableSkeleton columnCount={6} filterCount={1} />;
  }

  const inReview = rows.filter((row) => row.reviewStartedAt).length;

  return (
    <>
      <RowReveal rowsKey={rows.map((row) => row.id).join()}>
        <DataTable
          table={table}
          isFetching={list.isFetching}
          noun={['note', 'notes']}
          onRowClick={setSelected}
          empty={
            <div className="mx-auto max-w-sm space-y-1">
              <ClipboardCheck className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
              <p className="font-serif text-lg font-medium">Nothing waiting for you.</p>
              <p className="text-sm text-muted-foreground">
                New notes from writers who are not trusted yet will arrive here.
              </p>
            </div>
          }
        >
          <DataTableToolbar table={table} searchPlaceholder="Search titles…">
            <span className="flex items-center gap-3">
              {inReview > 0 && (
                <TableTotal
                  total={inReview}
                  noun={['being reviewed', 'being reviewed']}
                  className="hidden sm:inline"
                />
              )}
              <TableTotal total={list.data?.pageInfo.total} noun={['waiting', 'waiting']} />
            </span>
          </DataTableToolbar>
        </DataTable>
      </RowReveal>
      <ReviewSheet note={selected} onClose={() => setSelected(null)} />
    </>
  );
}

export default function ModerationReviewPage() {
  return (
    <div>
      <PageHeader
        label="Moderation"
        title="Review."
        description="Read each note in full, then approve it for readers or send it back with a kind word."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <PendingTable />
      </Suspense>
    </div>
  );
}
