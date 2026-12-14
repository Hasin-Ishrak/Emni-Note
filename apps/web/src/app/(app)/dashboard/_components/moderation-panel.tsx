'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ClipboardCheck, Clock, type LucideIcon, EyeOff, ScanEye, UserX, CheckCheck } from 'lucide-react';
import type { DashboardOverviewDto } from '@emni/shared';
import { fadeRise, staggerContainer } from '@/lib/motion';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Sparkline } from '@/components/charts/sparkline';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';
import { formatDayLong, sumDaily, waitingAge } from './dashboard-format';
import { SectionCard } from './section-card';

type Moderation = NonNullable<DashboardOverviewDto['moderation']>;

interface MiniStat {
  id: string;
  label: string;
  value: number;
  icon: LucideIcon;
  href?: string;
}

export function MiniStatGrid({ stats, className }: { stats: MiniStat[]; className?: string }) {
  return (
    <motion.ul
      variants={staggerContainer(0.04)}
      className={cn('grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5', className)}
    >
      {stats.map((stat) => {
        const Icon = stat.icon;
        const body = (
          <>
            <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{stat.label}</span>
            </span>
            <CountUp
              value={stat.value}
              className="mt-2 block text-2xl font-semibold leading-none tracking-tight"
            />
          </>
        );
        return (
          <motion.li key={stat.id} variants={fadeRise} className="min-w-0">
            {stat.href ? (
              <Link
                href={stat.href}
                aria-label={`${stat.label}: ${formatCount(stat.value)}. Open the list.`}
                className="block min-h-[4.75rem] rounded-xl bg-muted/45 p-3 outline-none transition-colors duration-200 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                {body}
              </Link>
            ) : (
              <div className="min-h-[4.75rem] rounded-xl bg-muted/45 p-3">{body}</div>
            )}
          </motion.li>
        );
      })}
    </motion.ul>
  );
}

export function ModerationPanel({ moderation, now }: { moderation: Moderation; now: number }) {
  const age = waitingAge(moderation.oldestPendingAt, now);
  const reviews = moderation.activity;
  const reviewTotal = sumDaily(reviews);

  return (
    <SectionCard
      title="Moderation"
      description="What is waiting for a moderator, and how the desk has kept up."
      action={
        <Button asChild variant="soft" size="sm">
          <Link href="/moderation/review">
            <ClipboardCheck aria-hidden="true" />
            Open review desk
          </Link>
        </Button>
      }
    >
      <div
        className={cn(
          'mb-4 flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm',
          age ? 'bg-signal-soft text-foreground' : 'bg-muted/50 text-muted-foreground',
        )}
        role="status"
      >
        {age ? (
          <>
            <Clock className="size-4 shrink-0 text-signal" aria-hidden="true" />
            <span>
              The oldest note has been waiting <span className="font-semibold">{age}</span>.
            </span>
          </>
        ) : (
          <>
            <CheckCheck className="size-4 shrink-0" aria-hidden="true" />
            Nothing is waiting. All caught up.
          </>
        )}
      </div>

      <MiniStatGrid
        stats={[
          {
            id: 'pending',
            label: 'Waiting for review',
            value: moderation.pendingReview,
            icon: ClipboardCheck,
            href: '/moderation/review',
          },
          { id: 'open', label: 'Open right now', value: moderation.inReview, icon: ScanEye },
          {
            id: 'hidden',
            label: 'Hidden',
            value: moderation.hidden,
            icon: EyeOff,
            href: '/moderation/hidden',
          },
          {
            id: 'banned',
            label: 'Read only people',
            value: moderation.bannedUsers,
            icon: UserX,
            href: '/moderation/users',
          },
          {
            id: 'today',
            label: 'Reviewed today',
            value: moderation.reviewedToday,
            icon: CheckCheck,
          },
        ]}
      />

      <div className="mt-5 border-t border-border/60 pt-4">
        <p className="mb-2 flex items-baseline justify-between gap-3 text-xs">
          <span className="font-medium">Reviews, last {reviews.length} days</span>
          <span className="text-muted-foreground">
            <CountUp value={reviewTotal} /> in total
          </span>
        </p>
        <Sparkline
          title={`Reviews decided over the last ${reviews.length} days`}
          values={reviews.map((day) => day.count)}
          labels={reviews.map((day) => day.date)}
          formatLabel={formatDayLong}
          noun={['review', 'reviews']}
        />
      </div>
    </SectionCard>
  );
}
