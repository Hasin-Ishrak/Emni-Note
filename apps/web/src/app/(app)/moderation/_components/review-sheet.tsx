'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import type { NoteSummaryDto, ReviewDecision } from '@emni/shared';
import {
  errorHint,
  errorMessage,
  fieldErrorsFrom,
  getNote,
  isAbortError,
  reviewNote,
} from '@/lib/api';
import { formatDateTime, readingMinutes, wordCount } from '@/lib/format';
import { reviewDecisionLabel } from '@/lib/labels';
import { queryKeys } from '@/lib/query-keys';
import { CategoryBadge, StatusBadge } from '@/components/status-badge';
import { QueryError } from '@/components/query-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

interface ReviewSheetProps {
  /** The row picked in the table. Null closes the sheet. */
  note: NoteSummaryDto | null;
  onClose: () => void;
}

/** Side sheet to read a pending note in full, then approve it or send it back. */
export function ReviewSheet({ note, onClose }: ReviewSheetProps) {
  return (
    <Sheet open={Boolean(note)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-[min(44rem,96vw)] gap-0 p-0">
        {note && <ReviewBody key={note.id} summary={note} onDone={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function ReviewBody({ summary, onDone }: { summary: NoteSummaryDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<ReviewDecision | null>(null);

  const detail = useQuery({
    queryKey: queryKeys.note(summary.id),
    queryFn: ({ signal }) => getNote(summary.id, signal),
  });

  const mutation = useMutation({
    mutationFn: (decision: ReviewDecision) =>
      reviewNote(summary.id, { decision, message: message.trim() }),
    onMutate: (decision) => setPendingDecision(decision),
    onSuccess: ({ notice }, decision) => {
      toast.success(
        notice?.text ??
          (decision === 'APPROVED'
            ? `“${summary.title}” is live.`
            : `“${summary.title}” went back to ${summary.author.name}.`),
      );
      onDone();
    },
    onError: (error) => {
      if (isAbortError(error)) return;
      const fields = fieldErrorsFrom(error);
      if (fields?.fieldErrors.message?.[0]) {
        setMessageError(fields.fieldErrors.message[0]);
        return;
      }
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: () => {
      setPendingDecision(null);
      void queryClient.invalidateQueries({ queryKey: ['moderation'] });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      void queryClient.invalidateQueries({ queryKey: ['audit'] });
    },
  });

  const note = detail.data;
  const busy = mutation.isPending;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetHeader className="border-b border-border px-6 pb-5 pt-6 pr-16 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={summary.status} hiddenAt={summary.hiddenAt} />
          <CategoryBadge category={summary.category} />
          {note && (
            <span className="text-2xs text-muted-foreground">
              {readingMinutes(wordCount(note.content))} min read
            </span>
          )}
        </div>
        <SheetTitle className="mt-3 font-serif text-2xl font-medium leading-tight tracking-tight [overflow-wrap:anywhere]">
          {summary.title}
        </SheetTitle>
        <SheetDescription>
          By {summary.author.name}, sent {formatDateTime(summary.updatedAt)}
        </SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 scroll-slim">
        {detail.isPending && (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className={index % 3 === 2 ? 'h-4 w-3/4' : 'h-4 w-full'} />
            ))}
          </div>
        )}
        {detail.isError && (
          <QueryError error={detail.error} onRetry={() => void detail.refetch()} compact />
        )}
        {note && (
          <>
            <div
              className="prose-note max-w-prose"
              dangerouslySetInnerHTML={{ __html: note.content }}
            />
            {note.reviews.length > 0 && (
              <div className="mt-8 border-t border-border pt-5">
                <h3 className="text-xs font-medium text-muted-foreground">Earlier reviews</h3>
                <ul className="mt-3 space-y-3">
                  {note.reviews.map((review) => (
                    <li key={review.id} className="text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={review.decision === 'APPROVED' ? 'success' : 'warning'}>
                          {reviewDecisionLabel(review.decision)}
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
          </>
        )}
      </div>

      <div className="space-y-3 border-t border-border bg-card/60 px-6 py-5">
        <div className="space-y-2">
          <Label htmlFor="review-message">A note for {summary.author.name} (optional)</Label>
          <Textarea
            id="review-message"
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (messageError) setMessageError(null);
            }}
            rows={3}
            maxLength={2000}
            placeholder="What worked, and what might change…"
            aria-invalid={Boolean(messageError)}
            aria-describedby={messageError ? 'review-message-error' : undefined}
            disabled={busy}
          />
          {messageError && (
            <p id="review-message-error" role="alert" className="text-xs text-destructive">
              {messageError}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            onClick={() => mutation.mutate('DECLINED')}
            disabled={busy || !note}
          >
            {pendingDecision === 'DECLINED' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Undo2 className="size-4" aria-hidden="true" />
            )}
            Send back
          </Button>
          <Button onClick={() => mutation.mutate('APPROVED')} disabled={busy || !note}>
            {pendingDecision === 'APPROVED' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            Approve and publish
          </Button>
        </div>
        <p className="text-2xs text-muted-foreground">
          Sending back resets the writer&apos;s trust, so their next notes come here first.
        </p>
      </div>
    </div>
  );
}
