'use client';

import Link from 'next/link';
import { ClipboardCheck } from 'lucide-react';
import type { DashboardOverviewDto } from '@emni/shared';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';
import { waitingAge } from './dashboard-format';
import { CardFooter, MetricTile, SectionCard } from './section-card';

type Moderation = NonNullable<DashboardOverviewDto['moderation']>;

interface ModerationCardProps {
  moderation: Moderation;
  now: number;
  /** Full width (no neighbour card): lay the four figures in one row. */
  wide?: boolean;
}

/** One compact card for the desk: what waits, what is open, and how long the oldest has waited. */
export function ModerationCard({ moderation, now, wide = false }: ModerationCardProps) {
  const age = waitingAge(moderation.oldestPendingAt, now);
  const today = moderation.reviewedToday;

  return (
    <SectionCard title="Moderation" icon={ClipboardCheck}>
      <dl className={cn('grid grid-cols-2 gap-3', wide && 'md:grid-cols-4')}>
        <MetricTile label="Waiting for review" hint="Notes in the queue">
          <CountUp value={moderation.pendingReview} />
        </MetricTile>
        <MetricTile label="In review" hint="Open with a moderator">
          <CountUp value={moderation.inReview} />
        </MetricTile>
        <MetricTile label="Read only people" hint="Banned accounts">
          <CountUp value={moderation.bannedUsers} />
        </MetricTile>
        <MetricTile
          label="Oldest waiting"
          hint={age ? 'Since it was sent' : 'All caught up'}
          className={cn(age && 'bg-signal-soft')}
        >
          <span className={cn(!age && 'text-muted-foreground')}>{age ?? 'None'}</span>
        </MetricTile>
      </dl>
      <CardFooter
        text={
          today === 0
            ? 'No reviews decided today yet.'
            : `${formatCount(today)} ${today === 1 ? 'review' : 'reviews'} decided today.`
        }
      >
        <Button asChild variant="soft" size="sm">
          <Link href="/moderation/review">
            <ClipboardCheck aria-hidden="true" />
            Open review desk
          </Link>
        </Button>
      </CardFooter>
    </SectionCard>
  );
}
