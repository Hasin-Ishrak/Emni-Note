'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ScrollText, Search } from 'lucide-react';
import {
  AUDIT_ACTIONS,
  AUDIT_OUTCOMES,
  type AuditOutcome,
} from '@emni/shared';
import { getAuditLog } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { useCursorPager } from '@/lib/use-cursor-pager';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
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

const DAY_OPTIONS = [7, 30, 90, 365] as const;

const ACTION_LABELS: Record<string, string> = {
  'auth.register': 'Opened an account',
  'auth.login': 'Signed in',
  'auth.login_failed': 'A sign in failed',
  'auth.logout': 'Signed out',
  'user.role_changed': 'Changed a role',
  'user.deleted': 'Deleted an account',
  'user.profile_updated': 'Updated a profile',
  'note.created': 'Wrote a note',
  'note.updated': 'Edited a note',
  'note.deleted': 'Deleted a note',
  'note.queued': 'Queued a note',
  'note.dequeued': 'Removed a note from the queue',
  'queue.reordered': 'Reordered the queue',
  'queue.post_all': 'Started publishing',
  'queue.recovered': 'Recovered the queue',
  'note.reviewed': 'Reviewed a note',
  'note.published': 'Published a note',
  'note.auto_approved': 'Published a note',
  'note.publish_failed': 'A note failed to publish',
  'comment.created': 'Commented',
  'comment.deleted': 'Removed a comment',
  'note.liked': 'Liked a note',
  'note.shared': 'Shared a note',
  'http.error': 'Something failed',
};

const HIDDEN_ACTIONS = new Set<string>(['audit.pruned']);

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrator',
  AUTHOR: 'Author',
  VIEWER: 'Reader',
};

function humanizeAction(action: string): string {
  const known = ACTION_LABELS[action];
  if (known) return known;
  const words = (action.split('.').pop() ?? action).replace(/[_-]+/g, ' ').trim();
  if (!words) return action;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const ACTION_OPTIONS = AUDIT_ACTIONS.filter((action) => !HIDDEN_ACTIONS.has(action)).map(
  (action) => ({ value: action, label: humanizeAction(action) }),
);

function outcomeVariant(outcome: AuditOutcome) {
  return outcome === 'SUCCESS' ? ('success' as const) : ('destructive' as const);
}

function AuditContent() {
  const searchParams = useSearchParams();
  const pager = useCursorPager({ defaultLimit: 50 });

  const initialOutcome = searchParams.get('outcome') as AuditOutcome | null;
  const initialAction = searchParams.get('action') ?? 'ALL';
  const parsedDays = Number.parseInt(searchParams.get('days') ?? '30', 10);

  const [action, setAction] = useState(() =>
    ACTION_OPTIONS.some((option) => option.value === initialAction) ? initialAction : 'ALL',
  );
  const [outcome, setOutcome] = useState<AuditOutcome | 'ALL'>(
    initialOutcome && AUDIT_OUTCOMES.includes(initialOutcome) ? initialOutcome : 'ALL',
  );
  const [days, setDays] = useState<number>(
    DAY_OPTIONS.includes(parsedDays as (typeof DAY_OPTIONS)[number]) ? parsedDays : 30,
  );
  const didMount = useRef(false);

  const { updateQuery } = pager;

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    updateQuery({
      action: action === 'ALL' ? null : action,
      outcome: outcome === 'ALL' ? null : outcome,
      days: days === 30 ? null : String(days),
    });
  }, [action, outcome, days, updateQuery]);

  const params = {
    limit: pager.limit,
    cursor: pager.cursor,
    action: action === 'ALL' ? undefined : action,
    outcome: outcome === 'ALL' ? undefined : outcome,
    days,
  };

  const auditQuery = useQuery({
    queryKey: queryKeys.audit(params),
    queryFn: ({ signal }) => getAuditLog(params, signal),
    placeholderData: keepPreviousData,
  });

  const items = (auditQuery.data?.items ?? []).filter(
    (entry) => !HIDDEN_ACTIONS.has(entry.action),
  );
  const hasFilters = action !== 'ALL' || outcome !== 'ALL' || days !== 30;

  const clearFilters = () => {
    setAction('ALL');
    setOutcome('ALL');
    setDays(30);
  };

  return (
    <div>
      <PageHeader
        label="Administration"
        title="Audit log."
        description="A plain record of who did what and when."
      />

      <div className="flex flex-col gap-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="w-[15rem]" aria-label="Filter by action">
              <SelectValue placeholder="All actions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All actions</SelectItem>
              {ACTION_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={outcome}
            onValueChange={(value) => setOutcome(value as AuditOutcome | 'ALL')}
          >
            <SelectTrigger className="w-[9.5rem]" aria-label="Filter by outcome">
              <SelectValue placeholder="All outcomes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All outcomes</SelectItem>
              <SelectItem value="SUCCESS">Success</SelectItem>
              <SelectItem value="FAILURE">Failure</SelectItem>
            </SelectContent>
          </Select>

          <Select value={String(days)} onValueChange={(value) => setDays(Number(value))}>
            <SelectTrigger className="w-[8.5rem]" aria-label="Filter by time range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAY_OPTIONS.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  Last {option} days
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>
      </div>

      <div className="mt-1" aria-busy={auditQuery.isFetching}>
        {auditQuery.isPending && (
          <div className="space-y-3 py-6" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        )}

        {auditQuery.isError && !auditQuery.isPending && (
          <QueryError
            error={auditQuery.error}
            onRetry={() => void auditQuery.refetch()}
            className="my-6"
          />
        )}

        {!auditQuery.isPending && !auditQuery.isError && items.length === 0 && (
          <EmptyState
            icon={hasFilters ? Search : ScrollText}
            title={hasFilters ? 'No entries match.' : 'No activity yet.'}
            description={
              hasFilters
                ? 'Try a wider time range or a different action or outcome.'
                : 'Entries appear here as people sign in, write, and publish.'
            }
            className="my-6"
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        )}

        {!auditQuery.isPending && !auditQuery.isError && items.length > 0 && (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[9.5rem]">When</TableHead>
                  <TableHead className="w-[10rem]">Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead className="w-[7rem]">Outcome</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="text-xs text-muted-foreground">
                      <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm">{entry.actorName ?? 'System'}</span>
                      {entry.actorRole && (
                        <span className="block text-2xs text-muted-foreground">
                          {ROLE_LABELS[entry.actorRole] ?? entry.actorRole}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="text-sm font-medium">{humanizeAction(entry.action)}</span>
                      {entry.message && (
                        <span className="mt-0.5 block max-w-md break-words text-2xs text-muted-foreground">
                          {entry.message}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={outcomeVariant(entry.outcome)}>
                        {entry.outcome === 'SUCCESS' ? 'Success' : 'Failure'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <Pagination
              page={pager.page}
              pageSize={pager.limit}
              pageSizeOptions={[20, 50, 100]}
              canPrev={pager.canPrev}
              canNext={auditQuery.data?.pageInfo.hasNext ?? false}
              onPrev={pager.prev}
              onNext={() => pager.next(auditQuery.data?.pageInfo.nextCursor ?? null)}
              onPageSize={pager.setLimit}
              disabled={auditQuery.isFetching}
              itemLabel="Entries"
              className="mt-6"
            />
          </>
        )}
      </div>
    </div>
  );
}

export default function AdminAuditLogPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <AuditContent />
    </Suspense>
  );
}
