'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, ShieldAlert, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { USER_ROLES, type PublicUserDto, type UserRole } from '@emni/shared';
import {
  deleteUser,
  errorHint,
  errorMessage,
  getUsers,
  isAbortError,
  updateUserRole,
} from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { useCursorPager, useDebouncedValue } from '@/lib/use-cursor-pager';
import { formatDate } from '@/lib/format';
import { initials } from '@/lib/utils';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Badge } from '@/components/ui/badge';
import { Pagination } from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const ROLE_LABELS: Record<UserRole, string> = {
  AUTHOR: 'Author',
  VIEWER: 'Reader',
  ADMIN: 'Administrator',
};

function UsersContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const pager = useCursorPager({ defaultLimit: 20 });

  const initialRole = (searchParams.get('role') ?? 'ALL') as UserRole | 'ALL';
  const [role, setRole] = useState<UserRole | 'ALL'>(
    USER_ROLES.includes(initialRole as UserRole) ? initialRole : 'ALL',
  );
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const debouncedSearch = useDebouncedValue(search, 350);
  const lastQuery = useRef(searchParams.get('q') ?? '');
  const [deleteTarget, setDeleteTarget] = useState<PublicUserDto | null>(null);

  const { updateQuery } = pager;
  useEffect(() => {
    const next = debouncedSearch.trim();
    if (next === lastQuery.current) return;
    lastQuery.current = next;
    updateQuery({ q: next || null });
  }, [debouncedSearch, updateQuery]);

  const params = {
    limit: pager.limit,
    cursor: pager.cursor,
    role: role === 'ALL' ? undefined : role,
    q: debouncedSearch.trim() || undefined,
  };

  const usersQuery = useQuery({
    queryKey: queryKeys.users(params),
    queryFn: ({ signal }) => getUsers(params, signal),
    placeholderData: keepPreviousData,
  });

  const roleMutation = useMutation({
    mutationFn: ({ user, nextRole }: { user: PublicUserDto; nextRole: UserRole }) =>
      updateUserRole(user.id, nextRole),
    onSuccess: ({ notice }) => {
      toast.success(notice?.text ?? 'Role updated.');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (user: PublicUserDto) => deleteUser(user.id),
    onSuccess: (notice) => {
      setDeleteTarget(null);
      toast.success(notice?.text ?? 'User deleted.');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
  });

  const changeRoleFilter = (next: UserRole | 'ALL') => {
    setRole(next);
    updateQuery({ role: next === 'ALL' ? null : next });
  };

  const hasFilters = role !== 'ALL' || search.trim().length > 0;
  const items = usersQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        label="Administration"
        title="People at the desk."
        description="Change roles carefully. Administrators can review and publish; authors can write; readers can only engage with published notes."
      />

      <div className="mb-5 flex items-start gap-3 rounded-xl border border-signal/35 bg-signal-soft/50 px-4 py-3 text-sm leading-relaxed">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
        <p>
          A workspace must keep at least one administrator. Removing or demoting the last one is
          blocked and reported here.
        </p>
      </div>

      <div className="flex flex-col gap-3 border-b border-border pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <label htmlFor="users-search" className="sr-only">
            Search people by name or email
          </label>
          <Input
            id="users-search"
            name="q"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or email…"
            autoComplete="off"
            spellCheck={false}
            className="pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={role}
            onValueChange={(value) => changeRoleFilter(value as UserRole | 'ALL')}
          >
            <SelectTrigger className="w-[11rem]" aria-label="Filter by role">
              <SelectValue placeholder="All roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All roles</SelectItem>
              {USER_ROLES.map((option) => (
                <SelectItem key={option} value={option}>
                  {ROLE_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRole('ALL');
                setSearch('');
                lastQuery.current = '';
                updateQuery({ role: null, q: null });
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      <div className="mt-1" aria-busy={usersQuery.isFetching}>
        {usersQuery.isPending && (
          <div className="space-y-3 py-6" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        )}

        {usersQuery.isError && !usersQuery.isPending && (
          <QueryError error={usersQuery.error} onRetry={() => void usersQuery.refetch()} className="my-6" />
        )}

        {!usersQuery.isPending && !usersQuery.isError && items.length === 0 && (
          <EmptyState
            icon={hasFilters ? Search : Users}
            title={hasFilters ? 'No people match.' : 'No accounts yet.'}
            description={
              hasFilters
                ? 'Try a different name, email, or role. Clear the filters to see everyone.'
                : 'Accounts appear here after registration.'
            }
            className="my-6"
            action={
              hasFilters ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setRole('ALL');
                    setSearch('');
                    lastQuery.current = '';
                    updateQuery({ role: null, q: null });
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        )}

        {!usersQuery.isPending && !usersQuery.isError && items.length > 0 && (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead className="w-[12rem]">Role</TableHead>
                  <TableHead className="hidden md:table-cell">Timezone</TableHead>
                  <TableHead className="hidden w-[8rem] lg:table-cell">Joined</TableHead>
                  <TableHead className="w-[5rem] text-right">Remove</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((person) => (
                  <TableRow key={person.id}>
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-brand-soft text-2xs font-semibold text-brand"
                          aria-hidden="true"
                        >
                          {initials(person.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{person.name}</p>
                          <p className="truncate text-2xs text-muted-foreground">{person.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Select
                          value={person.role}
                          onValueChange={(value) =>
                            roleMutation.mutate({ user: person, nextRole: value as UserRole })
                          }
                          disabled={
                            roleMutation.isPending && roleMutation.variables?.user.id === person.id
                          }
                        >
                          <SelectTrigger
                            className="h-9 w-[10.5rem] text-xs"
                            aria-label={`Role for ${person.name}`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {USER_ROLES.map((option) => (
                              <SelectItem key={option} value={option}>
                                {ROLE_LABELS[option]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {person.role === 'ADMIN' && <Badge variant="warning">Admin</Badge>}
                        {roleMutation.isPending && roleMutation.variables?.user.id === person.id && (
                          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                      {person.timezone}
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                      {formatDate(person.createdAt)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setDeleteTarget(person)}
                          aria-label={`Delete account for ${person.name}`}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <Pagination
              page={pager.page}
              pageSize={pager.limit}
              canPrev={pager.canPrev}
              canNext={usersQuery.data?.pageInfo.hasNext ?? false}
              onPrev={pager.prev}
              onNext={() => pager.next(usersQuery.data?.pageInfo.nextCursor ?? null)}
              onPageSize={pager.setLimit}
              disabled={usersQuery.isFetching}
              itemLabel="People"
              className="mt-6"
            />
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this account?"
        description={
          deleteTarget
            ? `${deleteTarget.name} (${deleteTarget.email}) will lose access immediately. Their published notes remain on the shelf. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete account"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <UsersContent />
    </Suspense>
  );
}
