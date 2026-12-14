'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CirclePause, Eye, Loader2, Undo2, UserRoundX } from 'lucide-react';
import { toast } from 'sonner';
import type { NoteSummaryDto, ReviewDecision } from '@emni/shared';
import {
  errorHint,
  errorMessage,
  fieldErrorsFrom,
  getNote,
  isAbortError,
  isApiError,
  reviewNote,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDateTime, readingMinutes, wordCount } from '@/lib/format';
import { READ_ONLY_COPY, reviewDecisionLabel } from '@/lib/labels';
import { durations, easings } from '@/lib/motion';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { WhyDisabled } from '@/components/account/why-disabled';
import { BanWriterButton } from '@/components/moderation/writer-ban';
import { CategoryBadge, StatusBadge } from '@/components/status-badge';
import { NoteGallery } from '@/components/notes/note-gallery';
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
import { useReviewClaim, type ReviewClaimState } from './use-review-claim';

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

const CLAIM_LINES: Record<
  Exclude<ReviewClaimState['status'], 'idle'> | 'readOnly',
  { text: string; tone: 'brand' | 'signal' | 'muted' }
> = {
  claiming: { text: 'Opening it for review…', tone: 'muted' },
  held: {
    text: 'You are reviewing this. The writer can’t change it while it’s open.',
    tone: 'brand',
  },
  taken: {
    text: 'Another moderator is reading this right now. You can read along while they decide.',
    tone: 'signal',
  },
  failed: {
    text: 'We could not hold this note for you, so the writer may still polish it while you read.',
    tone: 'muted',
  },
  readOnly: { text: READ_ONLY_COPY.moderate, tone: 'signal' },
};

function ClaimNotice({ status }: { status: keyof typeof CLAIM_LINES }) {
  const line = CLAIM_LINES[status];
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.p
        key={status}
        role="status"
        aria-live="polite"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4, transition: { duration: durations.fast, ease: easings.in } }}
        transition={{ duration: durations.base, ease: easings.out }}
        className={cn(
          'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm leading-snug',
          line.tone === 'brand' && 'border-brand/30 bg-brand-soft/60 text-foreground',
          line.tone === 'signal' && 'border-signal/35 bg-signal-soft/50 text-foreground',
          line.tone === 'muted' && 'border-border bg-muted/40 text-muted-foreground',
        )}
      >
        {status === 'claiming' ? (
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />
        ) : status === 'held' ? (
          <Eye className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
        ) : (
          <CirclePause className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
        )}
        <span className="min-w-0">{line.text}</span>
      </motion.p>
    </AnimatePresence>
  );
}

function ReviewBody({ summary, onDone }: { summary: NoteSummaryDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { isBanned } = useAuth();
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<ReviewDecision | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const pending = summary.status === 'PENDING_REVIEW';
  const { state: claim, markDecided } = useReviewClaim(summary.id, pending && !isBanned);

  const detail = useQuery({
    queryKey: queryKeys.note(summary.id),
    queryFn: ({ signal }) => getNote(summary.id, signal),
  });

  const mutation = useMutation({
    mutationFn: (decision: ReviewDecision) =>
      reviewNote(summary.id, { decision, message: message.trim() }),
    onMutate: (decision) => setPendingDecision(decision),
    onSuccess: ({ notice }, decision) => {
      markDecided();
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
      const fieldMessage =
        fields?.fieldErrors.message?.[0] ??
        (isApiError(error) && error.code === 'REVIEW_MESSAGE_REQUIRED'
          ? errorMessage(error)
          : null);
      if (fieldMessage) {
        setMessageError(fieldMessage);
        messageRef.current?.focus();
        return;
      }
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: () => {
      setPendingDecision(null);
      for (const queryKey of [['moderation'], ['notes'], ['audit'], queryKeys.dashboardOverview]) {
        void queryClient
          .invalidateQueries({ queryKey }, { cancelRefetch: false })
          .catch(() => undefined);
      }
    },
  });

  const note = detail.data;
  const busy = mutation.isPending;

  // Every decision waits for its prerequisites; the tooltip says which one is missing.
  const decisionBlocked = isBanned
    ? READ_ONLY_COPY.moderate
    : !note
      ? 'The note is still opening.'
      : claim.status === 'claiming'
        ? 'Holding the note for you first.'
        : claim.status === 'taken'
          ? 'Another moderator has this note open.'
          : null;
  const decisionsDisabled = Boolean(decisionBlocked) || busy;
  const noticeStatus = isBanned ? 'readOnly' : claim.status === 'idle' ? null : claim.status;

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

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-6 scroll-slim">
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
            <NoteGallery images={note.attachments} title={summary.title} />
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
                          {review.admin.name}, {formatDateTime(review.createdAt)}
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

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: durations.slow, ease: easings.out, delay: 0.08 }}
        className="border-t border-border bg-card/60"
      >
        <div className="space-y-3 px-6 pb-4 pt-5">
          {noticeStatus && <ClaimNotice status={noticeStatus} />}
          <div className="space-y-2">
            <Label htmlFor="review-message">A note for {summary.author.name} (optional)</Label>
            <Textarea
              ref={messageRef}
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
              disabled={busy || isBanned}
            />
            {messageError && (
              <p id="review-message-error" role="alert" className="text-xs text-destructive">
                {messageError}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <WhyDisabled reason={decisionBlocked}>
              <Button
                variant="outline"
                onClick={() => mutation.mutate('DECLINED')}
                disabled={decisionsDisabled}
                loading={pendingDecision === 'DECLINED'}
                className="w-full sm:w-auto"
              >
                {pendingDecision !== 'DECLINED' && <Undo2 aria-hidden="true" />}
                Send back
              </Button>
            </WhyDisabled>
            <WhyDisabled reason={decisionBlocked}>
              <Button
                onClick={() => mutation.mutate('APPROVED')}
                disabled={decisionsDisabled}
                loading={pendingDecision === 'APPROVED'}
                className="w-full sm:w-auto"
              >
                {pendingDecision !== 'APPROVED' && <Check aria-hidden="true" />}
                Approve and publish
              </Button>
            </WhyDisabled>
          </div>
          <p className="text-2xs text-muted-foreground">
            Sending back resets the writer&apos;s trust, so their next notes come here first.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-dashed border-border px-6 py-3">
          <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <UserRoundX className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              If {summary.author.name} keeps crossing the line, you can pause their writing.
            </span>
          </p>
          <BanWriterButton author={summary.author} />
        </div>
      </motion.div>
    </div>
  );
}
