'use client';

import { Suspense, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ShieldBan, UserRoundCheck, Users } from 'lucide-react';
import { USER_ROLES, type PublicUserDto } from '@emni/shared';
import { getModerationUsersPage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { roleLabel } from '@/lib/labels';
import { initials } from '@/lib/utils';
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
import { WhyDisabled } from '@/components/account/why-disabled';
import { BanDialog } from '@/components/moderation/ban-dialog';
import { banBlockReason, type BanActor } from '@/components/moderation/ban-rules';
import { BanStatus } from '@/components/moderation/ban-status';
import { RowReveal, TableTotal } from '@/components/moderation/table-motion';
import type { BanTarget } from '@/components/moderation/use-ban-actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const DEFAULT_SORTING = [{ id: 'createdAt', desc: true }];

interface PeopleActions {
  me: BanActor | null;
  onPick: (person: PublicUserDto) => void;
}

/** The Ban or Unban button of one row. Disabled with the reason when the rule says no. */
function BanCell({ person, actions }: { person: PublicUserDto; actions: PeopleActions }) {
  const blocked = banBlockReason(actions.me, person);
  const banned = Boolean(person.bannedAt);
  return (
    <div className="flex justify-end">
      <WhyDisabled reason={blocked} side="left">
        {banned ? (
          <Button
            variant="outline"
            size="sm"
            disabled={Boolean(blocked)}
            onClick={() => actions.onPick(person)}
            aria-label={`Unban ${person.name}`}
          >
            <UserRoundCheck aria-hidden="true" />
            Unban
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            disabled={Boolean(blocked)}
            onClick={() => actions.onPick(person)}
            className="text-destructive interactive:hover:bg-destructive/10 interactive:hover:text-destructive"
            aria-label={`Ban ${person.name}`}
          >
            <ShieldBan aria-hidden="true" />
            Ban
          </Button>
        )}
      </WhyDisabled>
    </div>
  );
}

function buildColumns(actions: PeopleActions): ColumnDef<PublicUserDto, unknown>[] {
  return [
    {
      accessorKey: 'name',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Person" />,
      meta: { label: 'Person' },
      enableHiding: false,
      cell: ({ row }) => {
        const person = row.original;
        return (
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-2xs font-semibold text-brand"
            >
              {initials(person.name)}
            </span>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <DataTableTruncate text={person.name} maxWidth="14rem" className="font-medium" />
                {person.id === actions.me?.id && (
                  <span className="shrink-0 text-2xs text-muted-foreground">This is you</span>
                )}
              </div>
              <DataTableTruncate
                text={person.email}
                maxWidth="16rem"
                className="text-xs text-muted-foreground"
              />
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'role',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Role" />,
      meta: {
        label: 'Role',
        variant: 'select',
        options: USER_ROLES.map((role) => ({ value: role, label: roleLabel(role) })),
      },
      cell: ({ row }) => (
        <Badge variant={row.original.role === 'ADMIN' ? 'default' : 'outline'}>
          {roleLabel(row.original.role)}
        </Badge>
      ),
    },
    {
      accessorKey: 'createdAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Joined" />,
      meta: { label: 'Joined', className: 'whitespace-nowrap' },
      cell: ({ row }) => (
        <time dateTime={row.original.createdAt} className="text-sm text-muted-foreground">
          {formatDate(row.original.createdAt)}
        </time>
      ),
    },
    {
      accessorKey: 'bannedAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      meta: { label: 'Status' },
      cell: ({ row }) => <BanStatus user={row.original} />,
    },
    {
      // Filter only: banned or active. Never shown as a column.
      id: 'banned',
      accessorFn: (person) => (person.bannedAt ? 'true' : 'false'),
      enableSorting: false,
      enableHiding: false,
      header: () => null,
      cell: () => null,
      meta: {
        label: 'Status',
        variant: 'select',
        options: [
          { value: 'false', label: 'Active' },
          { value: 'true', label: 'Banned' },
        ],
      },
    },
    {
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-[7.5rem] text-right' },
      cell: ({ row }) => <BanCell person={row.original} actions={actions} />,
    },
  ];
}

function PeopleTable() {
  const { user: me } = useAuth();
  const [target, setTarget] = useState<BanTarget | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const actor = useMemo<BanActor | null>(
    () => (me ? { id: me.id, role: me.role, bannedAt: me.bannedAt } : null),
    [me],
  );
  const columns = useMemo(
    () =>
      buildColumns({
        me: actor,
        onPick: (person) => {
          setTarget(person);
          setDialogOpen(true);
        },
      }),
    [actor],
  );

  const query = useDataTableQuery({ columns, defaultSorting: DEFAULT_SORTING });
  const list = useQuery({
    queryKey: queryKeys.moderationUsers({ ...query }),
    queryFn: ({ signal }) => getModerationUsersPage(toApiParams(query), signal),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.data ?? [];
  const { table } = useDataTable({
    columns,
    defaultSorting: DEFAULT_SORTING,
    data: rows,
    pageInfo: list.data?.pageInfo,
    enableRowSelection: false,
    initialColumnVisibility: { banned: false },
    getRowId: (row) => row.id,
  });

  if (list.isError && !list.data) {
    return <QueryError error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending) {
    return <DataTableSkeleton columnCount={5} filterCount={2} />;
  }

  return (
    <>
      <RowReveal rowsKey={rows.map((row) => row.id).join()}>
        <DataTable
          table={table}
          isFetching={list.isFetching}
          noun={['person', 'people']}
          empty={
            <div className="mx-auto max-w-sm space-y-1">
              <Users className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
              <p className="font-serif text-lg font-medium">No one matches.</p>
              <p className="text-sm text-muted-foreground">
                Try another name, or clear the filters.
              </p>
            </div>
          }
        >
          <DataTableToolbar table={table} searchPlaceholder="Search by name or email…">
            <TableTotal total={list.data?.pageInfo.total} noun={['person', 'people']} />
          </DataTableToolbar>
        </DataTable>
      </RowReveal>

      <BanDialog target={target} open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  );
}

export default function ModerationPeoplePage() {
  return (
    <div>
      <PageHeader
        label="Moderation"
        title="People."
        description="Everyone who reads and writes here. A ban keeps someone reading while their writing, comments, likes and shares pause."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <PeopleTable />
      </Suspense>
    </div>
  );
}
