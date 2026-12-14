'use client';

import { Suspense, useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ScrollText } from 'lucide-react';
import { AUDIT_OUTCOMES, AUDIT_SEVERITIES, type AuditLogDto } from '@emni/shared';
import { getAuditPage } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { auditOutcomeLabel, auditSeverityLabel, roleLabel } from '@/lib/labels';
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
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AUDIT_ACTION_OPTIONS,
  HIDDEN_AUDIT_ACTIONS,
  auditActionLabel,
  auditSentence,
} from './_lib/sentences';

const DEFAULT_SORTING = [{ id: 'createdAt', desc: true }];

const DAY_OPTIONS = [
  { value: '1', label: 'Last day' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last year' },
];

const SEVERITY_VARIANT = {
  INFO: 'muted',
  WARN: 'warning',
  ERROR: 'destructive',
} as const;

const columns: ColumnDef<AuditLogDto, unknown>[] = [
  {
    accessorKey: 'createdAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title="When" />,
    meta: { label: 'When', className: 'whitespace-nowrap' },
    enableHiding: false,
    size: 180,
    cell: ({ row }) => (
      <time
        dateTime={row.original.createdAt}
        title={formatDateTime(row.original.createdAt)}
        className="text-sm tabular text-muted-foreground"
      >
        {formatDateTime(row.original.createdAt)}
      </time>
    ),
  },
  {
    accessorKey: 'action',
    header: ({ column }) => <DataTableColumnHeader column={column} title="What happened" />,
    enableSorting: false,
    enableHiding: false,
    meta: { label: 'Action', variant: 'select', options: AUDIT_ACTION_OPTIONS },
    cell: ({ row }) => {
      const entry = row.original;
      const sentence = auditSentence(entry);
      return (
        <div className="min-w-0 space-y-0.5">
          <DataTableTruncate text={sentence} maxWidth="34rem" lines={2} className="text-sm" />
          <p className="text-2xs text-muted-foreground">
            {auditActionLabel(entry.action)}
            {entry.actorRole ? ` · ${roleLabel(entry.actorRole)}` : ''}
          </p>
        </div>
      );
    },
  },
  {
    accessorKey: 'outcome',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Outcome" />,
    enableSorting: false,
    meta: {
      label: 'Outcome',
      variant: 'select',
      options: AUDIT_OUTCOMES.map((value) => ({ value, label: auditOutcomeLabel(value) })),
    },
    cell: ({ row }) => (
      <Badge variant={row.original.outcome === 'SUCCESS' ? 'success' : 'destructive'}>
        {auditOutcomeLabel(row.original.outcome)}
      </Badge>
    ),
  },
  {
    accessorKey: 'severity',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Severity" />,
    enableSorting: false,
    meta: {
      label: 'Severity',
      variant: 'select',
      options: AUDIT_SEVERITIES.map((value) => ({ value, label: auditSeverityLabel(value) })),
    },
    cell: ({ row }) => (
      <Badge variant={SEVERITY_VARIANT[row.original.severity]}>
        {auditSeverityLabel(row.original.severity)}
      </Badge>
    ),
  },
  {
    accessorKey: 'message',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Detail" />,
    enableSorting: false,
    meta: { label: 'Detail' },
    cell: ({ row }) => (
      <DataTableTruncate
        text={row.original.message}
        maxWidth="20rem"
        className="text-sm text-muted-foreground"
        fallback="No detail"
      />
    ),
  },
  {
    // Filter only: the time window. Never shown as a column.
    id: 'days',
    accessorFn: () => null,
    enableSorting: false,
    enableHiding: false,
    header: () => null,
    cell: () => null,
    meta: { label: 'Time', variant: 'select', options: DAY_OPTIONS },
  },
];

function AuditTable() {
  const query = useDataTableQuery({ columns, defaultSorting: DEFAULT_SORTING });
  const list = useQuery({
    queryKey: ['audit', 'page', query],
    queryFn: ({ signal }) => getAuditPage(toApiParams(query), signal),
    placeholderData: keepPreviousData,
  });

  const rows = useMemo(
    () => (list.data?.data ?? []).filter((entry) => !HIDDEN_AUDIT_ACTIONS.has(entry.action)),
    [list.data],
  );

  const { table } = useDataTable({
    columns,
    defaultSorting: DEFAULT_SORTING,
    data: rows,
    pageInfo: list.data?.pageInfo,
    enableRowSelection: false,
    initialColumnVisibility: { days: false },
    getRowId: (row) => row.id,
  });

  if (list.isError && !list.data) {
    return <QueryError error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending) {
    return <DataTableSkeleton columnCount={5} filterCount={4} />;
  }

  const oldest = rows.at(-1)?.createdAt;

  return (
    <RowReveal rowsKey={rows.map((row) => row.id).join()}>
      <DataTable
        table={table}
        isFetching={list.isFetching}
        noun={['entry', 'entries']}
        empty={
          <div className="mx-auto max-w-sm space-y-1">
            <ScrollText className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
            <p className="font-serif text-lg font-medium">A quiet stretch.</p>
            <p className="text-sm text-muted-foreground">
              Nothing matches these filters. Try a wider time window.
            </p>
          </div>
        }
      >
        <DataTableToolbar table={table} searchPlaceholder="Search the log…">
          {oldest && (
            <span className="hidden text-2xs text-muted-foreground md:inline">
              This page reaches back to {formatDate(oldest)}
            </span>
          )}
          <TableTotal total={list.data?.pageInfo.total} noun={['entry', 'entries']} />
        </DataTableToolbar>
      </DataTable>
    </RowReveal>
  );
}

export default function AuditLogPage() {
  return (
    <div>
      <PageHeader
        label="Administration"
        title="Audit log."
        description="A calm record of what happened on the desk and who did it, newest first."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <AuditTable />
      </Suspense>
    </div>
  );
}
