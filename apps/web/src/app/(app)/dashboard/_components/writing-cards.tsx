'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Activity, ShieldCheck } from 'lucide-react';
import type { DashboardOverviewDto, UserRole } from '@emni/shared';
import { easings } from '@/lib/motion';
import { formatCount } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { ActivityChart } from './activity-chart';
import { alignDaily, formatDayLong, formatDayShort, sumDaily } from './dashboard-format';
import { SectionCard } from './section-card';

type Writing = NonNullable<DashboardOverviewDto['writing']>;

/* -------------------------------------------------------------------------- */
/* Trust                                                                       */
/* -------------------------------------------------------------------------- */

/** A compact progress card: how close the writer is to skipping review. */
export function TrustCard({ writing, role }: { writing: Writing; role: UserRole }) {
  const reduced = useReducedMotion();
  const { trusted, approvedCount, threshold } = writing.trust;
  const selfPublishing = role === 'MODERATOR' || role === 'ADMIN';
  const done = trusted || selfPublishing;
  const approved = Math.min(approvedCount, threshold);
  const toGo = Math.max(0, threshold - approvedCount);
  const share = done ? 1 : threshold > 0 ? approved / threshold : 0;

  const line = selfPublishing
    ? 'Your role publishes straight away, without a review.'
    : trusted
      ? 'Your notes go live without a review. A decline starts the count again.'
      : toGo === 1
        ? 'One more approved note and yours go live without a review.'
        : `${formatCount(toGo)} more approved notes and yours go live without a review.`;

  return (
    <SectionCard
      title="Trust"
      icon={ShieldCheck}
      action={
        <Badge variant={done ? 'success' : 'outline'} className="tabular text-xs">
          {selfPublishing
            ? 'Publishes directly'
            : trusted
              ? 'Trusted writer'
              : `${approved} of ${threshold}`}
        </Badge>
      }
    >
      <div
        role="progressbar"
        aria-label="Approvals towards trusted"
        aria-valuemin={0}
        aria-valuemax={done ? 1 : threshold}
        aria-valuenow={done ? 1 : approved}
        aria-valuetext={done ? 'Trusted' : `${approved} of ${threshold} approvals`}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <motion.span
          className="block h-full rounded-full bg-chart-live"
          style={{ width: `${Math.max(share * 100, share > 0 ? 4 : 0)}%`, originX: 0 }}
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.7, ease: easings.out, delay: 0.2 }}
        />
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{line}</p>
    </SectionCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Activity                                                                    */
/* -------------------------------------------------------------------------- */

export function ActivityCard({ writing }: { writing: Writing }) {
  const { created, published } = writing.activity;
  const { labels, values } = alignDaily(created, published);
  const startedTotal = sumDaily(created);
  const liveTotal = sumDaily(published);
  const days = labels.length;

  return (
    <SectionCard
      title="Writing activity"
      icon={Activity}
      description={`Notes you started and notes that went live, last ${days} days.`}
    >
      <ActivityChart
        title={`Writing activity, last ${days} days`}
        summary={`In the last ${days} days you started ${formatCount(startedTotal)} ${
          startedTotal === 1 ? 'note' : 'notes'
        } and ${formatCount(liveTotal)} went live.`}
        labels={labels}
        formatLabel={formatDayShort}
        formatLabelLong={formatDayLong}
        series={[
          {
            id: 'created',
            label: 'Started',
            color: 'hsl(var(--chart-draft))',
            values: values[0] ?? [],
            fill: false,
          },
          {
            id: 'published',
            label: 'Went live',
            color: 'hsl(var(--chart-live))',
            values: values[1] ?? [],
          },
        ]}
      />
    </SectionCard>
  );
}
