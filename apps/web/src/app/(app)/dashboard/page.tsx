'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { categoryLabel, statusHint, statusLabel } from '@/lib/labels';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  ArrowRight,
  Heart,
  ListOrdered,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  NOTE_CATEGORIES,
  NOTE_STATUSES,
  type NoteCategory,
  type NoteStatus,
  type NoteSummaryDto,
} from '@emni/shared';
import { deleteNote, errorMessage, getNotes } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { useDebouncedValue, useCursorPager } from '@/lib/use-cursor-pager';
import { formatCount, formatDateTime, relativeTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { cn } from '@/lib/utils';
import { StatusBadge, CategoryBadge } from '@/components/status-badge';
import { QueryError } from '@/components/query-error';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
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

const STAT_DEFS: { status: NoteStatus; label: string; note: string }[] = (
  ['DRAFT', 'QUEUED', 'PENDING_REVIEW', 'PUBLISHED'] as const
).map((status) => ({ status, label: statusLabel(status), note: statusHint(status) }));

function DashboardContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const pager = useCursorPager({ defaultLimit: 20 });

  const initialStatus = (searchParams.get('status') ?? 'ALL') as NoteStatus | 'ALL';
  const initialCategory = (searchParams.get('category') ?? 'ALL') as NoteCategory | 'ALL';
  const [status, setStatus] = useState<NoteStatus | 'ALL'>(
    NOTE_STATUSES.includes(initialStatus as NoteStatus) ? initialStatus : 'ALL',
  );
  const [category, setCategory] = useState<NoteCategory | 'ALL'>(
    NOTE_CATEGORIES.includes(initialCategory as NoteCategory) ? initialCategory : 'ALL',
  );
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const debouncedSearch = useDebouncedValue(search, 350);
  const lastQuery = useRef(searchParams.get('q') ?? '');
  const [deleteTarget, setDeleteTarget] = useState<NoteSummaryDto | null>(null);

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
    status: status === 'ALL' ? undefined : status,
    category: category === 'ALL' ? undefined : category,
    q: debouncedSearch.trim() || undefined,
  };

  const notesQuery = useQuery({
    queryKey: queryKeys.notes(params),
    queryFn: ({ signal }) => getNotes(params, signal),
    placeholderData: keepPreviousData,
  });

  const statQueries = useQueries({
    queries: STAT_DEFS.map((definition) => ({
      queryKey: queryKeys.noteStats(definition.status),
      queryFn: ({ signal }) => getNotes({ status: definition.status, limit: 50 }, signal),
      staleTime: 60_000,
    })),
  });

  const deleteMutation = useMutation({
    mutationFn: (note: NoteSummaryDto) => deleteNote(note.id),
    onSuccess: (notice) => {
      setDeleteTarget(null);
      toast.success(notice?.text ?? 'Note deleted.');
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.queue });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const changeStatus = (next: NoteStatus | 'ALL') => {
    setStatus(next);
    updateQuery({ status: next === 'ALL' ? null : next });
  };

  const changeCategory = (next: NoteCategory | 'ALL') => {
    setCategory(next);
    updateQuery({ category: next === 'ALL' ? null : next });
  };

  const hasFilters = status !== 'ALL' || category !== 'ALL' || search.trim().length > 0;

  const clearFilters = () => {
    setStatus('ALL');
    setCategory('ALL');
    setSearch('');
    lastQuery.current = '';
    updateQuery({ status: null, category: null, q: null });
  };

  const items = notesQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        label="Your desk"
        title="Everything you have written."
        description="Drafts, notes waiting their turn, notes in review and everything already out in the world. Newest first."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard/queue">
                <ListOrdered className="size-4" aria-hidden="true" />
                Your queue
              </Link>
            </Button>
            <Button asChild>
              <Link href="/dashboard/notes/new">
                <Plus className="size-4" aria-hidden="true" />
                New note
              </Link>
            </Button>
          </>
        }
      />

      <section aria-label="Note counts">
        <Reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" stagger={0.08}>
          {STAT_DEFS.map((definition, index) => {
            const query = statQueries[index];
            const count = query?.data?.items.length;
            const hasMore = query?.data?.pageInfo.hasNext;
            const active = status === definition.status;
            return (
              <button
                key={definition.status}
                data-reveal
                type="button"
                onClick={() => changeStatus(active ? 'ALL' : definition.status)}
                aria-pressed={active}
                aria-label={`${definition.label}: ${count ?? 'counting'}. Show only these notes.`}
                className={cn(
                  'surface surface-hover group flex min-h-[8rem] min-w-0 flex-col items-start justify-between gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-5',
                  active && 'border-brand/50 bg-brand-soft/60 shadow-glow',
                )}
              >
                <span className="flex w-full min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-muted-foreground">
                    {definition.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-1.5 shrink-0 rounded-full transition-colors',
                      active ? 'bg-brand' : 'bg-border group-hover:bg-brand/60',
                    )}
                  />
                </span>
                <span className="font-serif text-4xl leading-none sm:text-5xl">
                  {count === undefined ? (
                    <Skeleton className="h-9 w-12" />
                  ) : (
                    <>
                      <CountUp value={count} />
                      {hasMore && (
                        <span className="align-top text-lg text-muted-foreground">+</span>
                      )}
                    </>
                  )}
                </span>
                <span className="flex w-full min-w-0 items-center justify-between gap-2 text-2xs text-muted-foreground">
                  <span className="truncate">{definition.note}</span>
                  <ArrowRight
                    className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    aria-hidden="true"
                  />
                </span>
              </button>
            );
          })}
        </Reveal>
      </section>

      <div className="mt-10 flex flex-col gap-4 pb-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full min-w-0 lg:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <label htmlFor="notes-search" className="sr-only">
              Search your notes
            </label>
            <Input
              id="notes-search"
              name="q"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search your notes…"
              autoComplete="off"
              spellCheck={false}
              className="pl-10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={status}
              onValueChange={(value) => changeStatus(value as NoteStatus | 'ALL')}
            >
              <SelectTrigger className="w-[10.5rem]" aria-label="Filter by status">
                <SelectValue placeholder="Every status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Every status</SelectItem>
                {NOTE_STATUSES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {statusLabel(option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={category}
              onValueChange={(value) => changeCategory(value as NoteCategory | 'ALL')}
            >
              <SelectTrigger className="w-[9.5rem]" aria-label="Filter by category">
                <SelectValue placeholder="Every kind" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Every kind</SelectItem>
                {NOTE_CATEGORIES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {categoryLabel(option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-1" aria-busy={notesQuery.isFetching}>
        {notesQuery.isPending && (
          <div className="surface space-y-1 p-2" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4 px-3 py-3">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-20 rounded-full" />
                </div>
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="hidden h-3 w-16 md:block" />
              </div>
            ))}
          </div>
        )}

        {notesQuery.isError && !notesQuery.isPending && (
          <QueryError
            error={notesQuery.error}
            onRetry={() => void notesQuery.refetch()}
            className="my-6"
          />
        )}

        {!notesQuery.isPending && !notesQuery.isError && items.length === 0 && (
          <EmptyState
            icon={hasFilters ? Search : Pencil}
            title={hasFilters ? 'No notes match those filters.' : 'A clean page, waiting.'}
            description={
              hasFilters
                ? 'Try another status or kind, or clear the filters to see everything.'
                : 'Start with a daily note. One small observation is enough, and you can keep it as a draft until it feels right.'
            }
            className="my-6"
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Button asChild>
                  <Link href="/dashboard/notes/new">
                    <Plus className="size-4" aria-hidden="true" />
                    Write your first note
                  </Link>
                </Button>
              )
            }
          />
        )}

        {!notesQuery.isPending && !notesQuery.isError && items.length > 0 && (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Note</TableHead>
                  <TableHead className="w-[9.5rem]">Status</TableHead>
                  <TableHead className="hidden w-[8rem] md:table-cell">Updated</TableHead>
                  <TableHead className="hidden w-[9rem] lg:table-cell">Engagement</TableHead>
                  <TableHead className="w-[7rem] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((note) => (
                  <TableRow key={note.id}>
                    <TableCell className="max-w-[10rem] sm:max-w-xs lg:max-w-md">
                      <div className="flex min-w-0 flex-col gap-1">
                        <Link
                          href={`/dashboard/notes/${note.id}/edit`}
                          title={note.title}
                          className="block truncate font-serif text-base font-medium tracking-tight underline-offset-4 hover:text-brand hover:underline"
                        >
                          {note.title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2">
                          <CategoryBadge category={note.category} />
                          <span className="text-2xs text-muted-foreground md:hidden">
                            Updated {relativeTime(note.updatedAt)}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={note.status} />
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground md:table-cell">
                      <time dateTime={note.updatedAt} title={formatDateTime(note.updatedAt)}>
                        {relativeTime(note.updatedAt)}
                      </time>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="size-3" aria-hidden="true" />
                          {formatCount(note.likeCount)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="size-3" aria-hidden="true" />
                          {formatCount(note.commentCount)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Share2 className="size-3" aria-hidden="true" />
                          {formatCount(note.shareCount)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {note.status === 'PUBLISHED' && (
                          <Button
                            asChild
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Read ${note.title}`}
                          >
                            <Link href={`/notes/${note.id}`}>
                              <ArrowRight className="size-4" aria-hidden="true" />
                            </Link>
                          </Button>
                        )}
                        <Button
                          asChild
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit ${note.title}`}
                        >
                          <Link href={`/dashboard/notes/${note.id}/edit`}>
                            <Pencil className="size-4" aria-hidden="true" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${note.title}`}
                          onClick={() => setDeleteTarget(note)}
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
              canNext={notesQuery.data?.pageInfo.hasNext ?? false}
              onPrev={pager.prev}
              onNext={() => pager.next(notesQuery.data?.pageInfo.nextCursor ?? null)}
              onPageSize={pager.setLimit}
              disabled={notesQuery.isFetching}
              itemLabel="Notes"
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
        title="Delete this note?"
        description={
          deleteTarget
            ? `“${deleteTarget.title}” will be removed for good. If it is live or waiting in your queue, it leaves there too. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete note"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
