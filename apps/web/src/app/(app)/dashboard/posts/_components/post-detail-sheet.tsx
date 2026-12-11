'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, EyeOff, ImageIcon, Pencil, Send } from 'lucide-react';
import type { NoteSummaryDto, PublishAttemptDto, PublishRunDto } from '@emni/shared';
import { getNoteJobs } from '@/lib/api';
import { formatCount, formatDateTime, pluralize, relativeTime } from '@/lib/format';
import { publishJobStatusLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { describeMediaErrorParts } from '@/components/media/media-errors';
import { CategoryBadge, StatusBadge } from '@/components/status-badge';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';

export const postJobsKey = (noteId: string) => ['notes', 'jobs', noteId] as const;

/** "took 3 seconds", "took 2 minutes". Empty when either end is missing. */
function tookPhrase(start: string | null, end: string | null): string {
  if (!start || !end) return '';
  const ms = Date.parse(end) - Date.parse(start);
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) return 'took under a second';
  const seconds = Math.round(ms / 1000);
  if (seconds < 90) return `took ${pluralize(seconds, 'second')}`;
  return `took ${pluralize(Math.round(seconds / 60), 'minute')}`;
}

const RUN_DOT: Record<PublishRunDto['status'], string> = {
  PENDING: 'bg-muted-foreground/60',
  ACTIVE: 'bg-signal animate-soft-pulse',
  COMPLETED: 'bg-brand',
  FAILED: 'bg-destructive',
};

function FailureLine({
  code,
  attachmentName,
  className,
}: {
  code: string | null;
  attachmentName: string | null;
  className?: string;
}) {
  if (!code) return null;
  const parts = describeMediaErrorParts(code, attachmentName);
  return (
    <p className={cn('text-xs leading-relaxed', className)}>
      <span className="font-medium text-destructive">{parts.title}</span>{' '}
      <span className="text-foreground/80">{parts.reason}</span>{' '}
      <span className="text-muted-foreground">{parts.hint}</span>
    </p>
  );
}

function AttemptRow({ attempt }: { attempt: PublishAttemptDto }) {
  const failed = attempt.outcome === 'FAILED';
  const took = tookPhrase(attempt.startedAt, attempt.finishedAt);
  return (
    <li className="rounded-lg border border-border/60 bg-background/60 px-3 py-2">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span className="font-medium">
          Attempt {attempt.attempt}
          <span className={cn('ml-2 font-normal', failed ? 'text-destructive' : 'text-brand')}>
            {failed ? 'did not send' : 'sent'}
          </span>
        </span>
        <time dateTime={attempt.startedAt} className="text-2xs text-muted-foreground">
          {formatDateTime(attempt.startedAt)}
          {took ? `, ${took}` : ''}
        </time>
      </p>
      {failed && (
        <FailureLine
          code={attempt.errorCode}
          attachmentName={attempt.attachmentName}
          className="mt-1"
        />
      )}
    </li>
  );
}

function RunItem({ run, last }: { run: PublishRunDto; last: boolean }) {
  const when = run.startedAt ?? run.dispatchedAt ?? run.queuedAt;
  const took = tookPhrase(run.startedAt, run.finishedAt);
  const attempts = [...run.attemptLog].sort((a, b) => b.attempt - a.attempt);
  return (
    <li className="relative pl-7">
      {!last && (
        <span aria-hidden="true" className="absolute bottom-0 left-[0.4rem] top-4 w-px bg-border" />
      )}
      <span
        aria-hidden="true"
        className={cn(
          'absolute left-0 top-1.5 size-3.5 rounded-full ring-4 ring-popover',
          RUN_DOT[run.status],
        )}
      />
      <div className="pb-6">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-medium">{publishJobStatusLabel(run.status)}</span>
          <time dateTime={when} title={formatDateTime(when)} className="text-2xs text-muted-foreground">
            {relativeTime(when)}
          </time>
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Queued {formatDateTime(run.queuedAt)}
          {run.batchId ? ', as part of Post all' : ''}
          {run.attempts > 0
            ? `. ${run.attempts === 1 ? 'One attempt' : `${formatCount(run.attempts)} attempts`} of ${formatCount(run.maxAttempts)}`
            : ''}
          {took ? `, ${took}` : ''}.
        </p>
        {run.status === 'FAILED' && (
          <FailureLine
            code={run.errorCode}
            attachmentName={run.attachmentName}
            className="mt-2"
          />
        )}
        {attempts.length > 0 && (
          <ol className="mt-3 space-y-1.5" aria-label="Attempts, newest first">
            {attempts.map((attempt) => (
              <AttemptRow key={attempt.attempt} attempt={attempt} />
            ))}
          </ol>
        )}
      </div>
    </li>
  );
}

function SendingHistory({ noteId }: { noteId: string }) {
  const jobs = useQuery({
    queryKey: postJobsKey(noteId),
    queryFn: ({ signal }) => getNoteJobs(noteId, signal),
  });

  if (jobs.isPending) {
    return (
      <div className="space-y-3" aria-hidden="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (jobs.isError) {
    return <QueryError error={jobs.error} onRetry={() => void jobs.refetch()} />;
  }
  if (jobs.data.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
        <Send className="mb-2 size-4 text-brand" aria-hidden="true" />
        This note has not been sent yet. When it leaves your queue, each try will be written here.
      </div>
    );
  }
  return (
    <ol aria-label="Sends, newest first">
      {jobs.data.map((run, index) => (
        <RunItem key={run.id} run={run} last={index === jobs.data.length - 1} />
      ))}
    </ol>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-sm">{children}</dd>
    </div>
  );
}

interface PostDetailSheetProps {
  /** The row to show. Kept while the panel closes so the content does not vanish mid slide. */
  note: NoteSummaryDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Side panel for one row of My posts: a short summary and its sending history. */
export function PostDetailSheet({ note, open, onOpenChange }: PostDetailSheetProps) {
  const canOpen = note?.status === 'PUBLISHED' && !note.hiddenAt;
  return (
    <Sheet open={open && Boolean(note)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(32rem,94vw)] gap-6">
        {note && (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={note.status} hiddenAt={note.hiddenAt} />
                <CategoryBadge category={note.category} />
              </div>
              <SheetTitle className="mt-2 [overflow-wrap:anywhere]">{note.title}</SheetTitle>
              <SheetDescription className="line-clamp-3">
                {note.excerpt || 'No words yet. Open the note to keep writing.'}
              </SheetDescription>
            </SheetHeader>

            {note.hiddenAt && (
              <div className="flex gap-3 rounded-xl border border-border bg-muted/50 p-3 text-sm">
                <EyeOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-medium">Hidden from readers since {formatDateTime(note.hiddenAt)}.</p>
                  <p className="mt-0.5 text-muted-foreground [overflow-wrap:anywhere]">
                    {note.hiddenReason
                      ? `Moderator's note: ${note.hiddenReason}`
                      : 'The moderator left no reason.'}
                  </p>
                </div>
              </div>
            )}

            {note.lastErrorCode && !note.hiddenAt && note.status === 'FAILED' && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                <FailureLine code={note.lastErrorCode} attachmentName={null} />
              </div>
            )}

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-border/70 p-4">
              <Fact label="Written">{formatDateTime(note.createdAt)}</Fact>
              <Fact label="Last changed">{formatDateTime(note.updatedAt)}</Fact>
              <Fact label="Went live">
                {note.publishedAt ? formatDateTime(note.publishedAt) : 'Not yet'}
              </Fact>
              <Fact label="Images">
                <span className="inline-flex items-center gap-1.5">
                  <ImageIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  {note.attachmentCount > 0 ? formatCount(note.attachmentCount) : 'None'}
                </span>
              </Fact>
              <Fact label="Readers">
                {pluralize(note.likeCount, 'like')}, {pluralize(note.commentCount, 'comment')}
              </Fact>
              <Fact label="Shared">{pluralize(note.shareCount, 'time')}</Fact>
            </dl>

            <section aria-labelledby="sending-history-title" className="min-w-0">
              <h3 id="sending-history-title" className="mb-4 font-serif text-lg font-medium">
                Sending history
              </h3>
              <SendingHistory noteId={note.id} />
            </section>

            <div className="mt-auto flex flex-wrap gap-2 border-t border-border/70 pt-4">
              <Button asChild>
                <Link href={`/dashboard/notes/${note.id}/edit`}>
                  <Pencil aria-hidden="true" />
                  Edit
                </Link>
              </Button>
              {canOpen && (
                <Button asChild variant="outline">
                  <Link href={`/notes/${note.id}`}>
                    Open
                    <ArrowUpRight aria-hidden="true" />
                  </Link>
                </Button>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
