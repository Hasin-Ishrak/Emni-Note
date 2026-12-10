'use client';

import { Suspense, Fragment, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, ScrollText, Search } from 'lucide-react';
import {
  AUDIT_OUTCOMES,
  AUDIT_SEVERITIES,
  type AuditOutcome,
  type AuditSeverity,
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

function outcomeVariant(outcome: AuditOutcome) {
  return outcome === 'SUCCESS' ? ('success' as const) : ('destructive' as const);
}

function severityVariant(severity: AuditSeverity) {
  if (severity === 'ERROR') return 'destructive' as const;
  if (severity === 'WARN') return 'warning' as const;
  return 'muted' as const;
}

function AuditContent() {
  const searchParams = useSearchParams();
  const pager = useCursorPager({ defaultLimit: 50 });

  const initialOutcome = searchParams.get('outcome') as AuditOutcome | null;
  const initialSeverity = searchParams.get('severity') as AuditSeverity | null;
  const parsedDays = Number.parseInt(searchParams.get('days') ?? '30', 10);

  const [action, setAction] = useState(searchParams.get('action') ?? 'ALL');
  const [outcome, setOutcome] = useState<AuditOutcome | 'ALL'>(
    initialOutcome && AUDIT_OUTCOMES.includes(initialOutcome) ? initialOutcome : 'ALL',
  );
  const [severity, setSeverity] = useState<AuditSeverity | 'ALL'>(
    initialSeverity && AUDIT_SEVERITIES.includes(initialSeverity) ? initialSeverity : 'ALL',
  );
  const [days, setDays] = useState<number>(
    DAY_OPTIONS.includes(parsedDays as (typeof DAY_OPTIONS)[number]) ? parsedDays : 30,
  );
  const [expanded, setExpanded] = useState<string | null>(null);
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
      severity: severity === 'ALL' ? null : severity,
      days: days === 30 ? null : String(days),
    });
  }, [action, outcome, severity, days, updateQuery]);

  const params = {
    limit: pager.limit,
    cursor: pager.cursor,
    action: action === 'ALL' ? undefined : action,
    outcome: outcome === 'ALL' ? undefined : outcome,
    severity: severity === 'ALL' ? undefined : severity,
    days,
  };

  const auditQuery = useQuery({
    queryKey: queryKeys.audit(params),
    queryFn: ({ signal }) => getAuditLog(params, signal),
    placeholderData: keepPreviousData,
  });

  const items = auditQuery.data?.items ?? [];
  const hasFilters =
    action !== 'ALL' || outcome !== 'ALL' || severity !== 'ALL' || days !== 30;

  const clearFilters = () => {
    setAction('ALL');
    setOutcome('ALL');
    setSeverity('ALL');
    setDays(30);
  };

  return (
    <div>
      <PageHeader
        label="Administration"
        title="Audit log."
        description="Every consequential action, who took it, and what the API recorded. Read-only, newest first, pruned by retention."
      />

      <div className="flex flex-col gap-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="w-[13rem]" aria-label="Filter by action">
              <SelectValue placeholder="All actions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All actions</SelectItem>
              <SelectItem value="auth.login">auth.login</SelectItem>
              <SelectItem value="auth.login_failed">auth.login_failed</SelectItem>
              <SelectItem value="auth.register">auth.register</SelectItem>
              <SelectItem value="auth.logout">auth.logout</SelectItem>
              <SelectItem value="user.role_changed">user.role_changed</SelectItem>
              <SelectItem value="user.deleted">user.deleted</SelectItem>
              <SelectItem value="note.created">note.created</SelectItem>
              <SelectItem value="note.updated">note.updated</SelectItem>
              <SelectItem value="note.deleted">note.deleted</SelectItem>
              <SelectItem value="note.queued">note.queued</SelectItem>
              <SelectItem value="note.dequeued">note.dequeued</SelectItem>
              <SelectItem value="queue.reordered">queue.reordered</SelectItem>
              <SelectItem value="queue.post_all">queue.post_all</SelectItem>
              <SelectItem value="note.reviewed">note.reviewed</SelectItem>
              <SelectItem value="note.published">note.published</SelectItem>
              <SelectItem value="note.publish_failed">note.publish_failed</SelectItem>
              <SelectItem value="comment.created">comment.created</SelectItem>
              <SelectItem value="comment.deleted">comment.deleted</SelectItem>
              <SelectItem value="http.error">http.error</SelectItem>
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

          <Select
            value={severity}
            onValueChange={(value) => setSeverity(value as AuditSeverity | 'ALL')}
          >
            <SelectTrigger className="w-[9.5rem]" aria-label="Filter by severity">
              <SelectValue placeholder="All severities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All severities</SelectItem>
              <SelectItem value="INFO">Info</SelectItem>
              <SelectItem value="WARN">Warning</SelectItem>
              <SelectItem value="ERROR">Error</SelectItem>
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
            title={hasFilters ? 'No entries match.' : 'No audit entries yet.'}
            description={
              hasFilters
                ? 'Try a wider time range or a different action, outcome, or severity.'
                : 'Entries appear as people sign in, write, publish, and manage the desk.'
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
                  <TableHead className="hidden w-[7rem] md:table-cell">Outcome</TableHead>
                  <TableHead className="hidden w-[7rem] lg:table-cell">Severity</TableHead>
                  <TableHead className="w-[3.5rem] text-right">
                    <span className="sr-only">Details</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((entry) => {
                  const isOpen = expanded === entry.id;
                  const hasMetadata =
                    entry.metadata !== null && Object.keys(entry.metadata).length > 0;
                  return (
                    <Fragment key={entry.id}>
                      <TableRow>
                        <TableCell className="text-xs text-muted-foreground">
                          <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm">{entry.actorName ?? 'System'}</span>
                          {entry.actorRole && (
                            <span className="block text-2xs text-muted-foreground">
                              {entry.actorRole.toLowerCase()}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <code className="text-xs text-foreground/90">{entry.action}</code>
                          <span className="mt-0.5 block max-w-md truncate text-2xs text-muted-foreground">
                            {entry.message}
                          </span>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <Badge variant={outcomeVariant(entry.outcome)}>
                            {entry.outcome.toLowerCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <Badge variant={severityVariant(entry.severity)}>
                            {entry.severity.toLowerCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {hasMetadata ? (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setExpanded(isOpen ? null : entry.id)}
                              aria-expanded={isOpen}
                              aria-label={`${isOpen ? 'Hide' : 'Show'} metadata for ${entry.action}`}
                            >
                              <ChevronDown
                                className={isOpen ? 'size-4 rotate-180' : 'size-4'}
                                aria-hidden="true"
                              />
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                      {isOpen && hasMetadata && (
                        <TableRow key={`${entry.id}-meta`}>
                          <TableCell colSpan={6} className="bg-muted/40">
                            <div className="space-y-2 py-1">
                              <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
                                {entry.entityType && (
                                  <div>
                                    <dt className="text-muted-foreground">Entity type</dt>
                                    <dd>{entry.entityType}</dd>
                                  </div>
                                )}
                                {entry.entityId && (
                                  <div>
                                    <dt className="text-muted-foreground">Entity</dt>
                                    <dd className="break-all font-mono text-2xs">{entry.entityId}</dd>
                                  </div>
                                )}
                                <div>
                                  <dt className="text-muted-foreground">Message code</dt>
                                  <dd>{entry.messageCode}</dd>
                                </div>
                                {entry.requestId && (
                                  <div>
                                    <dt className="text-muted-foreground">Request</dt>
                                    <dd className="break-all font-mono text-2xs">{entry.requestId}</dd>
                                  </div>
                                )}
                              </dl>
                              <pre className="max-h-64 overflow-auto rounded-sm border border-border bg-background p-3 text-2xs leading-relaxed scroll-slim">
                                {JSON.stringify(entry.metadata, null, 2)}
                              </pre>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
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
