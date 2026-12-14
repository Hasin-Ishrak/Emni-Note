'use client';

import Link from 'next/link';
import type { MyNoteCountsDto, NoteStatus } from '@emni/shared';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';
import { Skeleton } from '@/components/ui/skeleton';

/** Lower case nouns for the stat pills: "8 drafts", "1 needs changes". */
const PILL_NOUNS: Record<NoteStatus | 'TOTAL' | 'HIDDEN', [string, string]> = {
  TOTAL: ['post', 'posts'],
  DRAFT: ['draft', 'drafts'],
  QUEUED: ['waiting', 'waiting'],
  PUBLISHING: ['sending', 'sending'],
  PENDING_REVIEW: ['in review', 'in review'],
  PUBLISHED: ['live', 'live'],
  REJECTED: ['needs changes', 'need changes'],
  FAILED: ['did not send', 'did not send'],
  HIDDEN: ['hidden', 'hidden'],
};

const PILL_ORDER: NoteStatus[] = [
  'DRAFT',
  'QUEUED',
  'PUBLISHING',
  'PENDING_REVIEW',
  'PUBLISHED',
  'REJECTED',
  'FAILED',
];

const DOT: Partial<Record<NoteStatus | 'HIDDEN', string>> = {
  DRAFT: 'bg-muted-foreground',
  QUEUED: 'bg-secondary-foreground/60',
  PUBLISHING: 'bg-signal',
  PENDING_REVIEW: 'bg-signal',
  PUBLISHED: 'bg-brand',
  REJECTED: 'bg-destructive',
  FAILED: 'bg-destructive',
  HIDDEN: 'bg-muted-foreground/70',
};

export function countPhrase(key: keyof typeof PILL_NOUNS, count: number): string {
  const [one, many] = PILL_NOUNS[key];
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

/** "8 drafts", with the number counting up. */
function CountPhrase({ id, count }: { id: keyof typeof PILL_NOUNS; count: number }) {
  const [one, many] = PILL_NOUNS[id];
  return (
    <span className="tabular">
      <CountUp value={count} /> {count === 1 ? one : many}
    </span>
  );
}

/** "124 posts, 8 drafts, 3 did not send" as one sentence, for screen readers and summaries. */
export function countsSentence(counts: MyNoteCountsDto): string {
  const parts = [countPhrase('TOTAL', counts.total)];
  for (const status of PILL_ORDER) {
    const value = counts.byStatus[status] ?? 0;
    if (value > 0) parts.push(countPhrase(status, value));
  }
  if (counts.hidden > 0) parts.push(countPhrase('HIDDEN', counts.hidden));
  return parts.join(', ');
}

interface PostCountsProps {
  counts: MyNoteCountsDto | undefined;
  /** Status filters currently applied, to mark the matching pill. */
  activeStatuses?: string[];
  hiddenActive?: boolean;
  className?: string;
}

const pillClass =
  'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** Small stat pills: "124 posts", "8 drafts", "3 did not send". Each one filters the table. */
export function PostCounts({
  counts,
  activeStatuses = [],
  hiddenActive = false,
  className,
}: PostCountsProps) {
  if (!counts) {
    return (
      <div className={cn('flex flex-wrap gap-2', className)} aria-hidden="true">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-8 w-24 rounded-full" />
        ))}
      </div>
    );
  }

  const noFilter = activeStatuses.length === 0 && !hiddenActive;
  const statuses = PILL_ORDER.filter((status) => (counts.byStatus[status] ?? 0) > 0);

  return (
    <nav aria-label="Your posts at a glance" className={cn('flex flex-wrap gap-2', className)}>
      <Link
        href="/dashboard/posts"
        aria-current={noFilter ? 'true' : undefined}
        className={cn(
          pillClass,
          noFilter
            ? 'border-brand/40 bg-brand-soft font-medium text-brand'
            : 'border-border bg-card text-foreground hover:border-foreground/30',
        )}
      >
        <CountPhrase id="TOTAL" count={counts.total} />
      </Link>
      {statuses.map((status) => {
        const active = activeStatuses.length === 1 && activeStatuses[0] === status;
        return (
          <Link
            key={status}
            href={`/dashboard/posts?status=${status}`}
            aria-current={active ? 'true' : undefined}
            className={cn(
              pillClass,
              active
                ? 'border-brand/40 bg-brand-soft font-medium text-brand'
                : 'border-border/80 bg-card/60 text-muted-foreground hover:border-foreground/30 hover:text-foreground',
            )}
          >
            <span aria-hidden="true" className={cn('size-1.5 rounded-full', DOT[status])} />
            <CountPhrase id={status} count={counts.byStatus[status] ?? 0} />
          </Link>
        );
      })}
      {counts.hidden > 0 && (
        <Link
          href="/dashboard/posts?hidden=true"
          aria-current={hiddenActive ? 'true' : undefined}
          className={cn(
            pillClass,
            hiddenActive
              ? 'border-brand/40 bg-brand-soft font-medium text-brand'
              : 'border-border/80 bg-card/60 text-muted-foreground hover:border-foreground/30 hover:text-foreground',
          )}
        >
          <span aria-hidden="true" className={cn('size-1.5 rounded-full', DOT.HIDDEN)} />
          <CountPhrase id="HIDDEN" count={counts.hidden} />
        </Link>
      )}
    </nav>
  );
}
