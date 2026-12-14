'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowUpRight,
  CircleCheck,
  FileText,
  Hourglass,
  Layers,
  PenLine,
  ScanEye,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardOverviewDto } from '@emni/shared';
import { fadeRise, staggerContainer } from '@/lib/motion';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';

type Writing = NonNullable<DashboardOverviewDto['writing']>;

interface StatDef {
  id: string;
  label: string;
  hint: string;
  value: number;
  href: string;
  icon: LucideIcon;
  /** Mark colour, matching the status chart. Icons only: text keeps text colours. */
  color: string;
  /** Draw attention when above zero. */
  alert?: boolean;
}

function statsFor(writing: Writing): StatDef[] {
  const by = writing.notes.byStatus;
  return [
    {
      id: 'total',
      label: 'Total notes',
      hint: 'everything you have written',
      value: writing.notes.total,
      href: '/dashboard/posts',
      icon: Layers,
      color: 'hsl(var(--foreground) / 0.7)',
    },
    {
      id: 'live',
      label: 'Live',
      hint: 'out in the world',
      value: by.PUBLISHED ?? 0,
      href: '/dashboard/posts?status=PUBLISHED',
      icon: CircleCheck,
      color: 'hsl(var(--chart-live))',
    },
    {
      id: 'review',
      label: 'Waiting for review',
      hint: 'with a moderator',
      value: by.PENDING_REVIEW ?? 0,
      href: '/dashboard/posts?status=PENDING_REVIEW',
      icon: ScanEye,
      color: 'hsl(var(--chart-review))',
    },
    {
      id: 'queue',
      label: 'In the waiting room',
      hint: writing.queue.sending > 0 ? 'sending now' : 'waiting their turn',
      value: writing.queue.waiting,
      href: '/dashboard/queue',
      icon: Hourglass,
      color: 'hsl(var(--chart-waiting))',
    },
    {
      id: 'drafts',
      label: 'Drafts',
      hint: 'still on your desk',
      value: by.DRAFT ?? 0,
      href: '/dashboard/posts?status=DRAFT',
      icon: FileText,
      color: 'hsl(var(--chart-draft))',
    },
    {
      id: 'failed',
      label: 'Did not send',
      hint: 'ready to try again',
      value: by.FAILED ?? 0,
      href: '/dashboard/posts?status=FAILED',
      icon: AlertCircle,
      color: 'hsl(var(--chart-failed))',
      alert: true,
    },
  ];
}

function StatTile({ stat }: { stat: StatDef }) {
  const Icon = stat.icon;
  const attention = stat.alert && stat.value > 0;
  return (
    <motion.li variants={fadeRise} className="min-w-0 bg-card">
      <Link
        href={stat.href}
        aria-label={`${stat.label}: ${formatCount(stat.value)}. Open the list.`}
        className={cn(
          'group relative flex h-full min-h-[8.5rem] min-w-0 flex-col justify-between gap-4 p-4 outline-none transition-colors duration-200 hover:bg-muted/45 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5',
          attention && 'bg-destructive/[0.04]',
        )}
      >
        <span className="flex items-center justify-between gap-2">
          <span
            className="flex size-8 items-center justify-center rounded-full bg-muted/70 transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:group-hover:scale-100"
            aria-hidden="true"
          >
            <Icon className="size-4" style={{ color: stat.color }} />
          </span>
          <ArrowUpRight
            className="size-4 -translate-x-1 translate-y-1 text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 ease-out group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          />
        </span>
        <span className="min-w-0">
          <span
            className={cn(
              'block truncate text-xs font-medium',
              attention ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {stat.label}
          </span>
          <CountUp
            value={stat.value}
            className="mt-1 block text-3xl font-semibold leading-none tracking-tight text-foreground"
          />
          <span className="mt-1.5 block truncate text-2xs text-muted-foreground">{stat.hint}</span>
        </span>
      </Link>
    </motion.li>
  );
}

/**
 * The six note counts in one ledger: hairlines between the cells instead of
 * six separate cards. Each cell opens the matching list.
 */
export function StatLedger({ writing }: { writing: Writing }) {
  return (
    <motion.section variants={fadeRise} aria-label="Your notes at a glance">
      <motion.ul
        variants={staggerContainer(0.05)}
        className="grid grid-cols-2 gap-px overflow-hidden rounded-[1.25rem] border border-border/75 bg-border/70 shadow-[0_1px_2px_hsl(var(--foreground)/0.035)] sm:grid-cols-3 xl:grid-cols-6"
      >
        {statsFor(writing).map((stat) => (
          <StatTile key={stat.id} stat={stat} />
        ))}
      </motion.ul>
    </motion.section>
  );
}

/** Calm callouts for notes that need the writer: failed sends and sent back notes. */
export function AttentionRow({ writing }: { writing: Writing }) {
  const failed = writing.notes.byStatus.FAILED ?? 0;
  const changes = writing.notes.byStatus.REJECTED ?? 0;
  if (failed === 0 && changes === 0) return null;
  return (
    <motion.div variants={fadeRise} className="flex flex-wrap gap-2">
      {failed > 0 && (
        <Link
          href="/dashboard/posts?status=FAILED"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-destructive/30 bg-destructive/5 px-4 text-sm text-destructive transition-colors duration-200 hover:border-destructive/60 hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <AlertCircle className="size-4" aria-hidden="true" />
          {failed === 1 ? '1 note did not send.' : `${formatCount(failed)} notes did not send.`} See
          why
        </Link>
      )}
      {changes > 0 && (
        <Link
          href="/dashboard/posts?status=REJECTED"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PenLine className="size-4" aria-hidden="true" />
          {changes === 1
            ? 'A reviewer left a word on 1 note'
            : `A reviewer left a word on ${formatCount(changes)} notes`}
        </Link>
      )}
    </motion.div>
  );
}
