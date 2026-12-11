'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Heart,
  ListOrdered,
  MessageSquare,
  Pencil,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { NoteStatus, NoteSummaryDto } from '@emni/shared';
import { deleteNote, errorMessage, getMyNoteCounts, getMyNotesPage } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { formatCount, formatDateTime, relativeTime } from '@/lib/format';
import { statusHint, statusLabel } from '@/lib/labels';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { PageHeader } from '@/components/page-header';
import { StatusBadge, CategoryBadge } from '@/components/status-badge';
import { QueryError } from '@/components/query-error';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { myPostsKeys } from './posts/_lib/keys';
import { countPhrase } from './posts/_components/post-counts';

const RECENT_LIMIT = 8;

const STAT_DEFS: { status: NoteStatus; label: string; note: string }[] = (
  ['DRAFT', 'QUEUED', 'PENDING_REVIEW', 'PUBLISHED'] as const
).map((status) => ({ status, label: statusLabel(status), note: statusHint(status) }));

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState<NoteSummaryDto | null>(null);

  const counts = useQuery({
    queryKey: myPostsKeys.counts,
    queryFn: ({ signal }) => getMyNoteCounts(signal),
    staleTime: 30_000,
  });

  const recent = useQuery({
    queryKey: myPostsKeys.recent(RECENT_LIMIT),
    queryFn: ({ signal }) =>
      getMyNotesPage({ page: 1, perPage: RECENT_LIMIT, sort: 'updatedAt.desc' }, signal),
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

  const items = recent.data?.data ?? [];
  const total = recent.data?.pageInfo.total ?? 0;
  const failed = counts.data?.byStatus.FAILED ?? 0;
  const needsChanges = counts.data?.byStatus.REJECTED ?? 0;

  return (
    <div>
      <PageHeader
        label="Your desk"
        title="Good to see you at the desk."
        description="A quiet look at where your writing stands. Tap a count to see those posts, or pick up where you left off below."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard/queue">
                <ListOrdered className="size-4" aria-hidden="true" />
                Waiting room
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

      <section aria-label="Your posts by status">
        <Reveal className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" stagger={0.08}>
          {STAT_DEFS.map((definition) => {
            const count = counts.data?.byStatus[definition.status];
            return (
              <Link
                key={definition.status}
                data-reveal
                href={`/dashboard/posts?status=${definition.status}`}
                aria-label={`${definition.label}: ${count === undefined ? 'counting' : formatCount(count)}. See these posts.`}
                className="surface surface-hover group flex min-h-[8rem] min-w-0 flex-col items-start justify-between gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-5"
              >
                <span className="flex w-full min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-muted-foreground">
                    {definition.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-border transition-colors group-hover:bg-brand/60"
                  />
                </span>
                <span className="font-serif text-4xl leading-none sm:text-5xl">
                  {count === undefined ? (
                    <Skeleton className="h-9 w-12" />
                  ) : (
                    <CountUp value={count} />
                  )}
                </span>
                <span className="flex w-full min-w-0 items-center justify-between gap-2 text-2xs text-muted-foreground">
                  <span className="truncate">{definition.note}</span>
                  <ArrowRight
                    className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            );
          })}
        </Reveal>

        {counts.isError && (
          <p className="mt-3 text-xs text-muted-foreground">
            The counts could not be loaded just now. They will return on the next visit.
          </p>
        )}

        {(failed > 0 || needsChanges > 0) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {failed > 0 && (
              <Link
                href="/dashboard/posts?status=FAILED"
                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-destructive/30 bg-destructive/5 px-3.5 text-xs text-destructive transition-colors hover:border-destructive/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AlertCircle className="size-3.5" aria-hidden="true" />
                {countPhrase('FAILED', failed)}, see why
              </Link>
            )}
            {needsChanges > 0 && (
              <Link
                href="/dashboard/posts?status=REJECTED"
                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {countPhrase('REJECTED', needsChanges)}, a reviewer left a word
              </Link>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="recent-title" className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-3 pb-4">
          <div>
            <h2 id="recent-title" className="font-serif text-2xl font-medium tracking-tight">
              Lately on your desk
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The last few notes you touched, newest first.
            </p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/posts">
              See all posts
              {total > 0 && <span className="text-muted-foreground">({formatCount(total)})</span>}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <div aria-busy={recent.isFetching}>
          {recent.isPending && (
            <div className="surface space-y-1 p-2" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, index) => (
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

          {recent.isError && !recent.isPending && (
            <QueryError
              error={recent.error}
              onRetry={() => void recent.refetch()}
              className="my-6"
            />
          )}

          {!recent.isPending && !recent.isError && items.length === 0 && (
            <EmptyState
              icon={Pencil}
              title="A clean page, waiting."
              description="Start with a daily note. One small observation is enough, and you can keep it as a draft until it feels right."
              className="my-2"
              action={
                <Button asChild>
                  <Link href="/dashboard/notes/new">
                    <Plus className="size-4" aria-hidden="true" />
                    Write your first note
                  </Link>
                </Button>
              }
            />
          )}

          {!recent.isPending && !recent.isError && items.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Note</TableHead>
                  <TableHead className="w-[9.5rem]">Status</TableHead>
                  <TableHead className="hidden w-[8rem] md:table-cell">Updated</TableHead>
                  <TableHead className="hidden w-[9rem] lg:table-cell">Readers</TableHead>
                  <TableHead className="w-[7rem] text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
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
                      <StatusBadge status={note.status} hiddenAt={note.hiddenAt} />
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
                          <span className="sr-only">likes</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="size-3" aria-hidden="true" />
                          {formatCount(note.commentCount)}
                          <span className="sr-only">comments</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Share2 className="size-3" aria-hidden="true" />
                          {formatCount(note.shareCount)}
                          <span className="sr-only">shares</span>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {note.status === 'PUBLISHED' && !note.hiddenAt && (
                          <Button
                            asChild
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Open ${note.title}`}
                          >
                            <Link href={`/notes/${note.id}`}>
                              <ArrowUpRight className="size-4" aria-hidden="true" />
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
          )}

          {!recent.isPending && !recent.isError && total > items.length && (
            <div className="mt-5 flex justify-center">
              <Button asChild variant="outline">
                <Link href="/dashboard/posts">
                  See all {formatCount(total)} posts
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          )}
        </div>
      </section>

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
