'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowUpRight,
  CircleCheck,
  FileText,
  Heart,
  PenLine,
  ScanEye,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardOverviewDto } from '@emni/shared';
import { fadeRise } from '@/lib/motion';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';
import { CARD_PADDING, GRID_GAP } from './section-card';

type Writing = NonNullable<DashboardOverviewDto['writing']>;

interface StatDef {
  id: string;
  label: string;
  hint: string;
  value: number;
  href: string;
  icon: LucideIcon;
  /** Mark colour for the icon only: text keeps text colours. */
  color: string;
}

function plural(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

function statsFor(writing: Writing): StatDef[] {
  const by = writing.notes.byStatus;
  const { likes, comments, shares } = writing.engagement;
  return [
    {
      id: 'live',
      label: 'Live',
      hint: 'Out in the world',
      value: by.PUBLISHED ?? 0,
      href: '/dashboard/posts?status=PUBLISHED',
      icon: CircleCheck,
      color: 'hsl(var(--chart-live))',
    },
    {
      id: 'review',
      label: 'Waiting for review',
      hint: 'With a moderator',
      value: by.PENDING_REVIEW ?? 0,
      href: '/dashboard/posts?status=PENDING_REVIEW',
      icon: ScanEye,
      color: 'hsl(var(--chart-review))',
    },
    {
      id: 'drafts',
      label: 'Drafts',
      hint: 'Still on your desk',
      value: by.DRAFT ?? 0,
      href: '/dashboard/posts?status=DRAFT',
      icon: FileText,
      color: 'hsl(var(--chart-draft))',
    },
    {
      id: 'reactions',
      label: 'Reader reactions',
      hint: `${plural(likes, 'like', 'likes')}, ${plural(comments, 'comment', 'comments')}, ${plural(shares, 'share', 'shares')}`,
      value: likes + comments + shares,
      href: '/dashboard/posts?status=PUBLISHED',
      icon: Heart,
      color: 'hsl(var(--brand))',
    },
  ];
}

function StatCard({ stat }: { stat: StatDef }) {
  const Icon = stat.icon;
  return (
    <motion.li variants={fadeRise} className="min-w-0">
      <Link
        href={stat.href}
        aria-label={`${stat.label}: ${formatCount(stat.value)}. ${stat.hint}. Open the list.`}
        className={cn(
          'panel group flex h-full min-w-0 flex-col gap-4 outline-none transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0',
          CARD_PADDING,
        )}
      >
        <span className="flex min-h-9 items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted/70"
              aria-hidden="true"
            >
              <Icon className="size-4" style={{ color: stat.color }} />
            </span>
            <span className="truncate text-sm font-medium text-muted-foreground">
              {stat.label}
            </span>
          </span>
          <ArrowUpRight
            className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          />
        </span>
        <span className="mt-auto min-w-0" aria-hidden="true">
          <CountUp
            value={stat.value}
            className="block text-3xl font-semibold leading-none tracking-tight text-foreground"
          />
          <span className="mt-2 block truncate text-xs text-muted-foreground">{stat.hint}</span>
        </span>
      </Link>
    </motion.li>
  );
}

/** Four equal cards: what is live, with a reviewer, on the desk, and what readers gave back. */
export function StatCards({ writing }: { writing: Writing }) {
  return (
    <section aria-label="Your notes at a glance">
      <ul className={cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4', GRID_GAP)}>
        {statsFor(writing).map((stat) => (
          <StatCard key={stat.id} stat={stat} />
        ))}
      </ul>
    </section>
  );
}

/**
 * One calm strip for notes that need the writer: sends that failed and notes a
 * reviewer sent back. Hidden when there is nothing to act on.
 */
export function AttentionStrip({ writing }: { writing: Writing }) {
  const failed = writing.notes.byStatus.FAILED ?? 0;
  const changes = writing.notes.byStatus.REJECTED ?? 0;
  if (failed === 0 && changes === 0) return null;

  const urgent = failed > 0;
  const Icon = urgent ? AlertCircle : PenLine;
  const linkClass =
    'inline-flex min-h-11 items-center gap-1 rounded-md px-2 font-medium underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <motion.div
      variants={fadeRise}
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[1.25rem] border px-4 py-1.5 text-sm sm:px-5',
        urgent
          ? 'border-destructive/30 bg-destructive/5 text-destructive'
          : 'border-border bg-muted/40 text-foreground',
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {failed > 0 && (
        <span className="flex flex-wrap items-center gap-x-1">
          {failed === 1 ? '1 note did not send.' : `${formatCount(failed)} notes did not send.`}
          <Link href="/dashboard/posts?status=FAILED" className={linkClass}>
            See why
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </span>
      )}
      {changes > 0 && (
        <span
          className={cn('flex flex-wrap items-center gap-x-1', urgent && 'text-muted-foreground')}
        >
          {changes === 1
            ? 'A reviewer left a word on 1 note.'
            : `A reviewer left a word on ${formatCount(changes)} notes.`}
          <Link href="/dashboard/posts?status=REJECTED" className={linkClass}>
            Read it
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </span>
      )}
    </motion.div>
  );
}
