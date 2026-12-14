'use client';

import { Suspense, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  BadgeCheck,
  MoreHorizontal,
  ShieldBan,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  UserCog,
  UserRoundCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { USER_ROLES, type PublicUserDto, type UserRole } from '@emni/shared';
import {
  deleteUser,
  errorHint,
  errorMessage,
  getUsersPage,
  isAbortError,
  updateUserRole,
  updateUserTrust,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import { roleLabel, TRUST_LABELS } from '@/lib/labels';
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
import { ConfirmDialog } from '@/components/confirm-dialog';
import { BanDialog } from '@/components/moderation/ban-dialog';
import { banBlockReason, type BanActor } from '@/components/moderation/ban-rules';
import { BanStatus } from '@/components/moderation/ban-status';
import { RowReveal, TableTotal } from '@/components/moderation/table-motion';
import type { BanTarget } from '@/components/moderation/use-ban-actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const TRUST_THRESHOLD = 3;
const DEFAULT_SORTING = [{ id: 'createdAt', desc: true }];

const ROLE_HINTS: Record<UserRole, string> = {
  AUTHOR: 'Writes notes. New notes go to review until trusted.',
  VIEWER: 'Reads, likes and comments. Does not write.',
  MODERATOR: 'Writes, reviews and hides notes. No access to users or the audit log.',
  ADMIN: 'Everything, including people and the audit log.',
};

interface RowActions {
  me: BanActor | null;
  onRole: (user: PublicUserDto) => void;
  onTrust: (user: PublicUserDto) => void;
  onDelete: (user: PublicUserDto) => void;
  onBan: (user: PublicUserDto) => void;
}

function TrustCell({ user }: { user: PublicUserDto }) {
  if (user.role === 'VIEWER')
    return <span className="text-xs text-muted-foreground">Not writing</span>;
  if (user.role === 'MODERATOR' || user.role === 'ADMIN') {
    return <span className="text-xs text-muted-foreground">Goes live directly</span>;
  }
  if (user.trusted) {
    return (
      <Badge variant="success">
        <BadgeCheck aria-hidden="true" />
        {TRUST_LABELS.trusted}
      </Badge>
    );
  }
  return (
    <Badge variant="muted">
      <Sparkles aria-hidden="true" />
      {Math.min(user.approvedCount, TRUST_THRESHOLD)} of {TRUST_THRESHOLD} approvals
    </Badge>
  );
}

function buildColumns(actions: RowActions): ColumnDef<PublicUserDto, unknown>[] {
  return [
    {
      accessorKey: 'name',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
      meta: { label: 'Name' },
      enableHiding: false,
      cell: ({ row }) => {
        const user = row.original;
        return (
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-2xs font-semibold text-brand"
              aria-hidden="true"
            >
              {initials(user.name)}
            </span>
            <div className="min-w-0">
              <DataTableTruncate text={user.name} maxWidth="14rem" className="font-medium" />
              {user.id === actions.me?.id && (
                <span className="text-2xs text-muted-foreground">This is you</span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'email',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
      meta: { label: 'Email' },
      cell: ({ row }) => (
        <DataTableTruncate
          text={row.original.email}
          maxWidth="16rem"
          className="text-muted-foreground"
        />
      ),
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
      id: 'trusted',
      accessorFn: (user) => user.trusted,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Trust" />,
      enableSorting: false,
      meta: {
        label: 'Trust',
        variant: 'select',
        options: [
          { value: 'true', label: TRUST_LABELS.trusted },
          { value: 'false', label: TRUST_LABELS.untrusted },
        ],
      },
      cell: ({ row }) => <TrustCell user={row.original} />,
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
      id: 'bannedAt',
      accessorFn: (user) => user.bannedAt,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Banned" />,
      enableSorting: false,
      meta: { label: 'Banned' },
      cell: ({ row }) => <BanStatus user={row.original} />,
    },
    {
      // Filter only: banned or active. Never shown as a column.
      id: 'banned',
      accessorFn: (user) => (user.bannedAt ? 'true' : 'false'),
      enableSorting: false,
      enableHiding: false,
      header: () => null,
      cell: () => null,
      meta: {
        label: 'Banned',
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
      size: 56,
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => {
        const user = row.original;
        const isMe = user.id === actions.me?.id;
        const canTrust = user.role === 'AUTHOR';
        const banned = Boolean(user.bannedAt);
        const banBlocked = banBlockReason(actions.me, user);
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Actions for ${user.name}`}>
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="truncate">{user.name}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={isMe} onSelect={() => actions.onRole(user)}>
                <UserCog className="size-4" aria-hidden="true" />
                Change role
              </DropdownMenuItem>
              {canTrust && (
                <DropdownMenuItem onSelect={() => actions.onTrust(user)}>
                  {user.trusted ? (
                    <ShieldOff className="size-4" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="size-4" aria-hidden="true" />
                  )}
                  {user.trusted ? 'Untrust' : 'Trust'}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={Boolean(banBlocked)}
                onSelect={() => actions.onBan(user)}
                className={
                  banned ? 'items-start' : 'items-start text-destructive focus:text-destructive'
                }
              >
                {banned ? (
                  <UserRoundCheck className="mt-0.5 size-4" aria-hidden="true" />
                ) : (
                  <ShieldBan className="mt-0.5 size-4" aria-hidden="true" />
                )}
                <span className="flex min-w-0 flex-col">
                  <span>{banned ? 'Unban' : 'Ban'}</span>
                  {banBlocked && (
                    <span className="text-2xs font-normal text-muted-foreground">{banBlocked}</span>
                  )}
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={isMe}
                onSelect={() => actions.onDelete(user)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];
}

function RoleDialog({
  user,
  onOpenChange,
  onConfirm,
  pending,
}: {
  user: PublicUserDto | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (role: UserRole) => void;
  pending: boolean;
}) {
  const [role, setRole] = useState<UserRole>(user?.role ?? 'AUTHOR');
  return (
    <ConfirmDialog
      open={Boolean(user)}
      onOpenChange={onOpenChange}
      title="Change role"
      description={user ? `Choose what ${user.name} can do on the desk.` : ''}
      confirmLabel="Save role"
      onConfirm={() => onConfirm(role)}
      pending={pending}
    >
      <div className="space-y-2">
        <Label htmlFor="role-select">Role</Label>
        <Select value={role} onValueChange={(value) => setRole(value as UserRole)}>
          <SelectTrigger id="role-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {USER_ROLES.map((option) => (
              <SelectItem key={option} value={option}>
                {roleLabel(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs leading-relaxed text-muted-foreground">{ROLE_HINTS[role]}</p>
      </div>
    </ConfirmDialog>
  );
}

function UsersTable() {
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const [roleTarget, setRoleTarget] = useState<PublicUserDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PublicUserDto | null>(null);
  const [banTarget, setBanTarget] = useState<BanTarget | null>(null);
  const [banOpen, setBanOpen] = useState(false);

  const onSettled = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    void queryClient.invalidateQueries({ queryKey: ['moderation', 'users'] });
    void queryClient.invalidateQueries({ queryKey: ['audit'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardOverview });
  };
  const onError = (error: unknown) => {
    if (isAbortError(error)) return;
    toast.error(errorMessage(error), { description: errorHint(error) });
  };

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: UserRole }) => updateUserRole(id, role),
    onSuccess: ({ user, notice }) => {
      setRoleTarget(null);
      toast.success(notice?.text ?? `${user.name} is now ${roleLabel(user.role).toLowerCase()}.`);
    },
    onError,
    onSettled,
  });

  const trustMutation = useMutation({
    mutationFn: (user: PublicUserDto) => updateUserTrust(user.id, !user.trusted),
    onSuccess: ({ user, notice }) => {
      toast.success(
        notice?.text ??
          (user.trusted
            ? `${user.name} is trusted. Their notes go live without review.`
            : `${user.name} is back to review.`),
      );
    },
    onError,
    onSettled,
  });

  const deleteMutation = useMutation({
    mutationFn: (user: PublicUserDto) => deleteUser(user.id),
    onSuccess: (notice) => {
      setDeleteTarget(null);
      toast.success(notice?.text ?? 'The account is deleted.');
    },
    onError,
    onSettled,
  });

  const { mutate: toggleTrust } = trustMutation;
  const actor = useMemo<BanActor | null>(
    () => (me ? { id: me.id, role: me.role, bannedAt: me.bannedAt } : null),
    [me],
  );
  const columns = useMemo(
    () =>
      buildColumns({
        me: actor,
        onRole: setRoleTarget,
        onTrust: (user) => toggleTrust(user),
        onDelete: setDeleteTarget,
        onBan: (user) => {
          setBanTarget(user);
          setBanOpen(true);
        },
      }),
    [actor, toggleTrust],
  );

  const query = useDataTableQuery({ columns, defaultSorting: DEFAULT_SORTING });
  const list = useQuery({
    queryKey: ['users', 'page', query],
    queryFn: ({ signal }) => getUsersPage(toApiParams(query), signal),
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
    return <DataTableSkeleton columnCount={columns.length - 1} filterCount={3} />;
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

      <BanDialog target={banTarget} open={banOpen} onOpenChange={setBanOpen} />

      <RoleDialog
        key={roleTarget?.id ?? 'none'}
        user={roleTarget}
        onOpenChange={(open) => {
          if (!open && !roleMutation.isPending) setRoleTarget(null);
        }}
        onConfirm={(role) => {
          if (!roleTarget) return;
          if (role === roleTarget.role) {
            setRoleTarget(null);
            return;
          }
          roleMutation.mutate({ id: roleTarget.id, role });
        }}
        pending={roleMutation.isPending}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleteTarget(null);
        }}
        title="Delete this account?"
        description={
          deleteTarget
            ? `${deleteTarget.name} and their notes, comments and likes will be removed. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete account"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />
    </>
  );
}

export default function AdminUsersPage() {
  return (
    <div>
      <PageHeader
        label="Administration"
        title="Users."
        description="Everyone with a key to the desk. Change roles, grant trust, pause someone with a ban, or close an account."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <UsersTable />
      </Suspense>
    </div>
  );
}
