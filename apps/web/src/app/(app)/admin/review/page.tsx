'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Loader2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  NoteSummaryDto,
  PageInfo,
  ReviewDecision,
  ReviewNoteInput,
} from '@emni/shared';
import {
  errorMessage,
  fieldErrorsFrom,
  getNote,
  getPendingReviews,
  isAbortError,
  reviewNote,
} from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { useCursorPager } from '@/lib/use-cursor-pager';
import { formatDate, formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { StatusBadge, CategoryBadge } from '@/components/status-badge';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type PendingReviewPage = { items: NoteSummaryDto[]; pageInfo: PageInfo };

function ReviewContent() {
  const pager = useCursorPager({ defaultLimit: 10 });
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [decision, setDecision] = useState<ReviewDecision>('APPROVED');
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const pendingQuery = useQuery({
    queryKey: queryKeys.pendingReviews({ limit: pager.limit, cursor: pager.cursor }),
    queryFn: ({ signal }) =>
      getPendingReviews({ limit: pager.limit, cursor: pager.cursor }, signal),
  });

  const items = pendingQuery.data?.items ?? [];

  useEffect(() => {
    if (dialogOpen) return;
    if (items.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !items.some((item) => item.id === selectedId)) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedId, dialogOpen]);

  const detailQuery = useQuery({
    queryKey: queryKeys.note(selectedId ?? 'none'),
    queryFn: ({ signal }) => getNote(selectedId as string, signal),
    enabled: Boolean(selectedId),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ noteId, input }: { noteId: string; input: ReviewNoteInput }) =>
      reviewNote(noteId, input),
    onMutate: ({ noteId }) => {
      // Drop the note from the list as soon as the decision starts, then let the
      // mutation confirm it. The previous pages are kept for a clean rollback.
      void queryClient.cancelQueries(
        { queryKey: ['reviews'] },
        { revert: false, silent: true },
      );
      const previous = queryClient.getQueriesData<PendingReviewPage>({
        queryKey: ['reviews', 'pending'],
      });
      for (const [key, data] of previous) {
        if (!data) continue;
        queryClient.setQueryData<PendingReviewPage>(key, {
          ...data,
          items: data.items.filter((item) => item.id !== noteId),
        });
      }
      setSelectedId(null);
      return { previous, noteId };
    },
    onSuccess: ({ notice }) => {
      toast.success(notice?.text ?? 'Review recorded.');
      setDialogOpen(false);
      setMessage('');
      setMessageError(null);
      setFormError(null);
    },
    onError: (error, _variables, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          queryClient.setQueryData(key, data);
        }
      }
      if (context?.noteId) setSelectedId(context.noteId);
      if (isAbortError(error)) return;
      const fields = fieldErrorsFrom(error);
      if (fields) {
        setMessageError(fields.fieldErrors.message?.[0] ?? null);
        setFormError(fields.formErrors[0] ?? null);
      } else {
        toast.error(errorMessage(error));
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.queue });
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
    },
  });

  const openReview = (nextDecision: ReviewDecision) => {
    setDecision(nextDecision);
    setMessage('');
    setMessageError(null);
    setFormError(null);
    setDialogOpen(true);
  };

  const submitReview = () => {
    if (!selectedId || reviewMutation.isPending) return;
    reviewMutation.mutate({
      noteId: selectedId,
      input: { decision, message: message.trim() },
    });
  };

  const detail = detailQuery.data;
  const selectedSummary = items.find((item) => item.id === selectedId);

  return (
    <div>
      <PageHeader
        label="Administration"
        title="Review."
        description="Read each note in full, then approve it for the public shelf or decline it. A message to the author is optional."
      />

      {pendingQuery.isError && !pendingQuery.data && (
        <QueryError error={pendingQuery.error} onRetry={() => void pendingQuery.refetch()} />
      )}

      {pendingQuery.isPending && (
        <div className="grid gap-6 lg:grid-cols-[21rem_minmax(0,1fr)]" aria-busy="true">
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-24 w-full" />
            ))}
          </div>
          <Skeleton className="h-96 w-full" />
        </div>
      )}

      {!pendingQuery.isPending && !pendingQuery.isError && items.length === 0 && (
        <EmptyState
          icon={ClipboardCheck}
          title="Nothing waiting for review."
          description="The queue is clear of notes that need a decision. New submissions will appear here as authors send them through."
          action={
            <Button asChild variant="outline">
              <Link href="/dashboard/queue">Open the queue</Link>
            </Button>
          }
        />
      )}

      {!pendingQuery.isPending && !pendingQuery.isError && items.length > 0 && (
        <div className="grid gap-8 lg:grid-cols-[21rem_minmax(0,1fr)] lg:items-start">
          <section aria-label="Notes awaiting review" className="min-w-0">
            <div className="border-b border-border pb-2">
              <h2 className="text-xs font-medium text-muted-foreground">
                Waiting ({items.length}
                {pendingQuery.data?.pageInfo.hasNext ? '+' : ''})
              </h2>
            </div>
            <ul className="divide-y divide-border border-b border-border">
              {items.map((item) => {
                const active = item.id === selectedId;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      aria-pressed={active}
                      className={cn(
                        'flex w-full flex-col gap-2 border-l-2 px-3 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'border-brand bg-brand-soft/45'
                          : 'border-transparent hover:bg-muted/50',
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <CategoryBadge category={item.category} />
                        <span className="text-2xs text-muted-foreground">
                          {formatDate(item.updatedAt)}
                        </span>
                      </div>
                      <span className="font-serif text-base font-medium leading-snug tracking-tight">
                        {item.title}
                      </span>
                      <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {item.excerpt}
                      </span>
                      <span className="text-2xs text-muted-foreground">by {item.author.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <nav
              aria-label="Review pagination"
              className="mt-4 flex items-center justify-between gap-2"
            >
              <Button
                variant="outline"
                size="sm"
                onClick={pager.prev}
                disabled={!pager.canPrev || pendingQuery.isFetching}
                aria-label="Previous page of pending notes"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                Previous
              </Button>
              <span className="text-xs tabular text-muted-foreground">Page {pager.page}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => pager.next(pendingQuery.data?.pageInfo.nextCursor ?? null)}
                disabled={!pendingQuery.data?.pageInfo.hasNext || pendingQuery.isFetching}
                aria-label="Next page of pending notes"
              >
                Next
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </nav>
          </section>

          <section
            aria-label="Selected note"
            className="min-w-0 rounded-md border border-border bg-card"
          >
            {detailQuery.isPending && selectedId && (
              <div className="space-y-4 p-6" aria-busy="true">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-10 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <div className="space-y-3 pt-6">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <Skeleton key={index} className="h-4 w-full" />
                  ))}
                </div>
              </div>
            )}

            {detailQuery.isError && !detailQuery.isPending && (
              <div className="p-6">
                <QueryError
                  error={detailQuery.error}
                  onRetry={() => void detailQuery.refetch()}
                />
              </div>
            )}

            {detail && !detailQuery.isPending && (
              <>
                <header className="border-b border-border p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={detail.status} />
                    <CategoryBadge category={detail.category} />
                    <span className="text-2xs text-muted-foreground">
                      Submitted {formatDateTime(detail.updatedAt)}
                    </span>
                  </div>
                  <h2 className="mt-3 font-serif text-3xl font-medium leading-[1.08] tracking-tight text-balance">
                    {detail.title}
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    by <span className="font-medium text-foreground">{detail.author.name}</span>
                  </p>
                </header>

                {detail.excerpt && (
                  <p className="border-b border-border px-5 py-4 font-serif text-lg leading-relaxed text-muted-foreground sm:px-6">
                    {detail.excerpt}
                  </p>
                )}

                <div className="max-h-[52vh] overflow-y-auto px-5 py-6 scroll-slim sm:px-8">
                  <div
                    className="prose-note max-w-prose"
                    dangerouslySetInnerHTML={{ __html: detail.content }}
                  />
                </div>

                {detail.reviews.length > 0 && (
                  <div className="border-t border-border px-5 py-4 sm:px-6">
                    <h3 className="text-xs font-medium text-muted-foreground">Review history</h3>
                    <ul className="mt-3 space-y-3">
                      {detail.reviews.map((review) => (
                        <li key={review.id} className="text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={review.decision === 'APPROVED' ? 'success' : 'destructive'}
                            >
                              {review.decision === 'APPROVED' ? 'Approved' : 'Declined'}
                            </Badge>
                            <span className="text-2xs text-muted-foreground">
                              {review.admin.name} · {formatDateTime(review.createdAt)}
                            </span>
                          </div>
                          {review.message && (
                            <p className="mt-1 leading-relaxed text-muted-foreground">
                              {review.message}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <footer className="flex flex-col gap-2 border-t border-border p-5 sm:flex-row sm:justify-end sm:p-6">
                  <Button
                    variant="destructive"
                    onClick={() => openReview('DECLINED')}
                    disabled={reviewMutation.isPending}
                  >
                    <X className="size-4" aria-hidden="true" />
                    Decline…
                  </Button>
                  <Button onClick={() => openReview('APPROVED')} disabled={reviewMutation.isPending}>
                    <Check className="size-4" aria-hidden="true" />
                    Approve…
                  </Button>
                </footer>
              </>
            )}
          </section>
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!reviewMutation.isPending) setDialogOpen(open);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {decision === 'APPROVED' ? 'Approve this note?' : 'Decline this note?'}
            </DialogTitle>
            <DialogDescription>
              {decision === 'APPROVED'
                ? 'Approving publishes the note to the public shelf immediately. You can add an optional message below.'
                : 'Declining returns the note to the author. You can add an optional message below.'}
            </DialogDescription>
          </DialogHeader>

          {selectedSummary && (
            <p className="rounded-sm border border-border bg-background/60 px-3 py-2 font-serif text-base">
              “{selectedSummary.title}” by {selectedSummary.author.name}
            </p>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-sm border border-destructive/35 bg-destructive/5 px-3 py-2 text-sm"
            >
              {formError}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="review-message">Message to the author (optional)</Label>
            <Textarea
              id="review-message"
              name="message"
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                if (messageError) setMessageError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  submitReview();
                }
              }}
              maxLength={2000}
              rows={4}
              placeholder="Say what worked and what should change…"
              aria-invalid={Boolean(messageError)}
              aria-describedby={messageError ? 'review-message-error' : 'review-message-hint'}
              disabled={reviewMutation.isPending}
            />
            {messageError ? (
              <p id="review-message-error" role="alert" className="text-xs text-destructive">
                {messageError}
              </p>
            ) : (
              <p id="review-message-hint" className="text-xs text-muted-foreground">
                Leave this blank to send no message. Press Enter to confirm, Shift+Enter for a new
                line.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={reviewMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant={decision === 'APPROVED' ? 'default' : 'destructive'}
              onClick={submitReview}
              disabled={reviewMutation.isPending}
            >
              {reviewMutation.isPending && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              {reviewMutation.isPending
                ? 'Recording…'
                : decision === 'APPROVED'
                  ? 'Approve and publish'
                  : 'Decline and return'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminReviewPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <ReviewContent />
    </Suspense>
  );
}
