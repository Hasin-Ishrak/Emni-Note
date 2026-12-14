'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Heart, MessageSquare, Share2, ShieldCheck, Sparkles } from 'lucide-react';
import type { DashboardOverviewDto, UserRole } from '@emni/shared';
import { fadeRise } from '@/lib/motion';
import { formatCount } from '@/lib/format';
import { statusLabel } from '@/lib/labels';
import { AreaChart } from '@/components/charts/area-chart';
import { ProgressRing } from '@/components/charts/progress-ring';
import { SegmentedBar, type SegmentPart } from '@/components/charts/segmented-bar';
import { CountUp } from '@/components/motion/count-up';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { alignDaily, formatDayLong, formatDayShort, sumDaily } from './dashboard-format';
import { SectionCard } from './section-card';

type Writing = NonNullable<DashboardOverviewDto['writing']>;

/* -------------------------------------------------------------------------- */
/* Trust                                                                       */
/* -------------------------------------------------------------------------- */

export function TrustCard({ writing, role }: { writing: Writing; role: UserRole }) {
  const { trusted, approvedCount, threshold } = writing.trust;
  const selfPublishing = role === 'MODERATOR' || role === 'ADMIN';
  const approved = Math.min(approvedCount, threshold);
  const toGo = Math.max(0, threshold - approvedCount);

  if (trusted || selfPublishing) {
    return (
      <SectionCard
        title="Trust"
        description={
          selfPublishing
            ? 'Your role publishes straight away, without a review.'
            : 'Your notes go live without waiting for a review.'
        }
      >
        <div className="flex items-center gap-4">
          <ProgressRing value={1} max={1} size={72} thickness={7} label="Trusted writer">
            <ShieldCheck className="size-6 text-brand" aria-hidden="true" />
          </ProgressRing>
          <div className="min-w-0 space-y-1.5">
            <Badge variant="success" className="gap-1 text-xs">
              <Sparkles aria-hidden="true" />
              {selfPublishing ? 'Publishes directly' : 'Trusted writer'}
            </Badge>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {selfPublishing
                ? 'Moderators and admins skip the review step.'
                : 'A decline or a hidden note starts the count again.'}
            </p>
          </div>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title="Trust"
      description={`After ${threshold} approved notes, yours go live without a review.`}
    >
      <div className="flex items-center gap-4">
        <ProgressRing
          value={approved}
          max={threshold}
          size={72}
          thickness={7}
          label={`${approved} of ${threshold} approvals to trusted`}
        >
          <span className="text-lg font-semibold leading-none">
            <CountUp value={approved} />
            <span className="text-xs font-normal text-muted-foreground">/{threshold}</span>
          </span>
        </ProgressRing>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">
            {approved} of {threshold} approvals to trusted
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {toGo === 1
              ? 'One more approved note and you are trusted.'
              : `${toGo} more approved notes to go. A decline or a hidden note starts again.`}
          </p>
        </div>
      </div>
    </SectionCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Engagement                                                                  */
/* -------------------------------------------------------------------------- */

export function EngagementCard({ writing }: { writing: Writing }) {
  const { likes, comments, shares } = writing.engagement;
  const items = [
    { id: 'likes', label: likes === 1 ? 'like' : 'likes', value: likes, icon: Heart },
    {
      id: 'comments',
      label: comments === 1 ? 'comment' : 'comments',
      value: comments,
      icon: MessageSquare,
    },
    { id: 'shares', label: shares === 1 ? 'share' : 'shares', value: shares, icon: Share2 },
  ];
  return (
    <SectionCard title="From your readers" description="Received on your live notes.">
      <ul className="grid grid-cols-3 gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li
              key={item.id}
              className="flex min-w-0 flex-col items-start gap-2 rounded-xl bg-muted/45 p-3"
            >
              <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0">
                <CountUp
                  value={item.value}
                  className="block text-2xl font-semibold leading-none tracking-tight"
                />
                <span className="mt-1 block truncate text-2xs text-muted-foreground">
                  {item.label}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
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
  const summary = `In the last ${days} days you started ${formatCount(startedTotal)} ${
    startedTotal === 1 ? 'note' : 'notes'
  } and ${formatCount(liveTotal)} went live.`;

  return (
    <SectionCard
      title="Writing activity"
      description={`Notes you started and notes that went live, last ${days} days.`}
      action={
        <dl className="hidden items-center gap-5 sm:flex">
          <div className="text-right">
            <dt className="text-2xs text-muted-foreground">Started</dt>
            <dd className="text-lg font-semibold leading-tight">
              <CountUp value={startedTotal} />
            </dd>
          </div>
          <div className="text-right">
            <dt className="text-2xs text-muted-foreground">Went live</dt>
            <dd className="text-lg font-semibold leading-tight">
              <CountUp value={liveTotal} />
            </dd>
          </div>
        </dl>
      }
    >
      <AreaChart
        title={`Writing activity, last ${days} days`}
        summary={summary}
        labels={labels}
        formatLabel={formatDayShort}
        formatLabelLong={formatDayLong}
        yLabel="Notes per day"
        xLabel={`Last ${days} days`}
        height={190}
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

/* -------------------------------------------------------------------------- */
/* Status breakdown                                                            */
/* -------------------------------------------------------------------------- */

export function StatusCard({ writing }: { writing: Writing }) {
  const by = writing.notes.byStatus;
  const hidden = writing.notes.hidden;
  const parts: SegmentPart[] = [
    {
      id: 'draft',
      label: statusLabel('DRAFT'),
      value: by.DRAFT ?? 0,
      color: 'hsl(var(--chart-draft))',
      href: '/dashboard/posts?status=DRAFT',
    },
    {
      id: 'waiting',
      label: statusLabel('QUEUED'),
      value: (by.QUEUED ?? 0) + (by.PUBLISHING ?? 0),
      color: 'hsl(var(--chart-waiting))',
      href: '/dashboard/queue',
    },
    {
      id: 'review',
      label: statusLabel('PENDING_REVIEW'),
      value: by.PENDING_REVIEW ?? 0,
      color: 'hsl(var(--chart-review))',
      href: '/dashboard/posts?status=PENDING_REVIEW',
    },
    {
      id: 'live',
      label: statusLabel('PUBLISHED'),
      value: by.PUBLISHED ?? 0,
      color: 'hsl(var(--chart-live))',
      href: '/dashboard/posts?status=PUBLISHED',
    },
    {
      id: 'changes',
      label: statusLabel('REJECTED'),
      value: by.REJECTED ?? 0,
      color: 'hsl(var(--chart-changes))',
      href: '/dashboard/posts?status=REJECTED',
    },
    {
      id: 'failed',
      label: statusLabel('FAILED'),
      value: by.FAILED ?? 0,
      color: 'hsl(var(--chart-failed))',
      href: '/dashboard/posts?status=FAILED',
    },
  ];

  return (
    <SectionCard
      title="Where your notes stand"
      description="Every note you have written, by state."
      action={
        <Button asChild variant="ghost" size="sm" className="-mr-2">
          <Link href="/dashboard/posts">
            My posts
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      <SegmentedBar title="Your notes by state" parts={parts} />
      {hidden > 0 && (
        <motion.p
          variants={fadeRise}
          className="mt-4 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
        >
          {hidden === 1
            ? '1 live note is hidden by a moderator.'
            : `${formatCount(hidden)} live notes are hidden by a moderator.`}
        </motion.p>
      )}
    </SectionCard>
  );
}
