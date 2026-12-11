'use client';

import { Suspense, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { NOTE_CATEGORIES, type HiddenNoteDto } from '@emni/shared';
import { errorHint, errorMessage, getModerationHidden, isAbortError, unhideNote } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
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
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CategoryBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const DEFAULT_SORTING = [{ id: 'hiddenAt', desc: true }];

const baseColumns: ColumnDef<HiddenNoteDto, unknown>[] = [
  {
    accessorKey: 'title',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Note" />,
    meta: { label: 'Note' },
    enableHiding: false,
    cell: ({ row }) => (
      <div className="min-w-0 space-y-0.5">
        <DataTableTruncate
          text={row.original.title}
          maxWidth="22rem"
          className="font-serif text-base font-medium"
        />
        <p className="text-xs text-muted-foreground">by {row.original.author.name}</p>
      </div>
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
    accessorKey: 'hiddenReason',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Reason" />,
    enableSorting: false,
    meta: { label: 'Reason' },
    cell: ({ row }) => (
      <DataTableTruncate
        text={row.original.hiddenReason}
        maxWidth="20rem"
        lines={2}
        className="text-sm text-muted-foreground"
        fallback="No reason given"
      />
    ),
  },
  {
    id: 'hiddenBy',
    accessorFn: (note) => note.hiddenBy.name,
    header: ({ column }) => <DataTableColumnHeader column={column} title="Hidden by" />,
    enableSorting: false,
    meta: { label: 'Hidden by' },
    cell: ({ row }) => <DataTableTruncate text={row.original.hiddenBy.name} maxWidth="10rem" />,
  },
  {
    accessorKey: 'hiddenAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Hidden on" />,
    meta: { label: 'Hidden on', className: 'whitespace-nowrap' },
    cell: ({ row }) => (
      <time dateTime={row.original.hiddenAt} className="text-sm text-muted-foreground">
        {formatDateTime(row.original.hiddenAt)}
      </time>
    ),
  },
];

function HiddenTable() {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<HiddenNoteDto | null>(null);

  const query = useDataTableQuery({ columns: baseColumns, defaultSorting: DEFAULT_SORTING });
  const list = useQuery({
    queryKey: ['moderation', 'hidden', query],
    queryFn: ({ signal }) => getModerationHidden(toApiParams(query), signal),
    placeholderData: keepPreviousData,
  });

  const mutation = useMutation({
    mutationFn: (note: HiddenNoteDto) => unhideNote(note.id),
    onSuccess: ({ notice }, note) => {
      setTarget(null);
      toast.success(notice?.text ?? `“${note.title}” is back in view.`);
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['moderation'] });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
    },
  });

  const columns = useMemo<ColumnDef<HiddenNoteDto, unknown>[]>(
    () => [
      ...baseColumns,
      {
        id: 'actions',
        enableSorting: false,
        enableHiding: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          <Button variant="outline" size="sm" onClick={() => setTarget(row.original)}>
            <Eye className="size-4" aria-hidden="true" />
            Unhide
          </Button>
        ),
      },
    ],
    [],
  );

  const { table } = useDataTable({
    columns,
    defaultSorting: DEFAULT_SORTING,
    data: list.data?.data ?? [],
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

  return (
    <>
      <DataTable
        table={table}
        isFetching={list.isFetching}
        noun={['hidden note', 'hidden notes']}
        empty={
          <div className="mx-auto max-w-sm space-y-1">
            <EyeOff className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
            <p className="font-serif text-lg font-medium">Nothing is hidden.</p>
            <p className="text-sm text-muted-foreground">
              Every live note is in view. Notes you hide will wait here.
            </p>
          </div>
        }
      >
        <DataTableToolbar table={table} searchPlaceholder="Search titles…" />
      </DataTable>

      <ConfirmDialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setTarget(null);
        }}
        title="Bring this note back?"
        description={
          target
            ? `“${target.title}” will be visible to readers again. The writer's trust stays as it is.`
            : ''
        }
        confirmLabel="Unhide"
        pending={mutation.isPending}
        onConfirm={() => {
          if (target) mutation.mutate(target);
        }}
      />
    </>
  );
}

export default function ModerationHiddenPage() {
  return (
    <div>
      <PageHeader
        label="Moderation"
        title="Hidden notes."
        description="Notes taken out of view. Writers still see them, with your reason beside them."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <HiddenTable />
      </Suspense>
    </div>
  );
}
