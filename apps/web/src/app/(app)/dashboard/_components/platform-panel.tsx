'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CircleCheck,
  CircleX,
  Database,
  Heart,
  MessageSquare,
  Server,
  Share2,
  ShieldCheck,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardOverviewDto, NoteCategory, UserRole } from '@emni/shared';
import { fadeRise, staggerContainer } from '@/lib/motion';
import { categoryLongLabel, roleLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { BarList } from '@/components/charts/bar-list';
import { Sparkline } from '@/components/charts/sparkline';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';
import { formatDayLong, sumDaily } from './dashboard-format';
import { SectionCard } from './section-card';

type Platform = NonNullable<DashboardOverviewDto['platform']>;

const ROLE_ORDER: UserRole[] = ['AUTHOR', 'VIEWER', 'MODERATOR', 'ADMIN'];
const CATEGORY_ORDER: NoteCategory[] = ['DAILY', 'LONG_TERM'];

function plural(role: UserRole): string {
  const label = roleLabel(role);
  return `${label}s`;
}

function Figure({ label, value, icon: Icon }: { label: string; value: number; icon: LucideIcon }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-2xs text-muted-foreground">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </p>
      <CountUp value={value} className="mt-1 block text-xl font-semibold leading-none tracking-tight" />
    </div>
  );
}

export function PlatformPanel({ platform }: { platform: Platform }) {
  const { users, notes, engagement, signups } = platform;
  return (
    <SectionCard
      title="Across Emni"
      description="Everyone on the platform, what they write and how readers respond."
      action={
        <Button asChild variant="ghost" size="sm" className="-mr-2">
          <Link href="/admin/users">
            All users
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      <motion.div variants={staggerContainer(0.06)} className="grid gap-6 md:grid-cols-3">
        <motion.div variants={fadeRise} className="min-w-0">
          <p className="text-xs font-medium">People</p>
          <p className="mt-1 text-3xl font-semibold leading-none tracking-tight">
            <CountUp value={users.total} />
          </p>
          <BarList
            className="mt-4"
            title="People by role"
            items={ROLE_ORDER.map((role) => ({
              id: role,
              label: plural(role),
              value: users.byRole[role] ?? 0,
              href: `/admin/users?role=${role}`,
            }))}
          />
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/60 pt-3">
            <Figure label="Trusted" value={users.trusted} icon={ShieldCheck} />
            <Figure label="Read only" value={users.banned} icon={UserX} />
          </div>
        </motion.div>

        <motion.div variants={fadeRise} className="min-w-0">
          <p className="text-xs font-medium">Notes</p>
          <p className="mt-1 text-3xl font-semibold leading-none tracking-tight">
            <CountUp value={notes.total} />
          </p>
          <BarList
            className="mt-4"
            title="Notes by kind"
            items={CATEGORY_ORDER.map((category) => ({
              id: category,
              label: categoryLongLabel(category),
              value: notes.byCategory[category] ?? 0,
            }))}
          />
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border/60 pt-3">
            <Figure label="Live" value={notes.published} icon={BookOpen} />
            <Figure label="Not live yet" value={Math.max(0, notes.total - notes.published)} icon={CalendarClock} />
          </div>
        </motion.div>

        <motion.div variants={fadeRise} className="min-w-0">
          <p className="text-xs font-medium">Readers</p>
          <div className="mt-2 grid grid-cols-3 gap-3">
            <Figure label="Likes" value={engagement.likes} icon={Heart} />
            <Figure label="Comments" value={engagement.comments} icon={MessageSquare} />
            <Figure label="Shares" value={engagement.shares} icon={Share2} />
          </div>
          <div className="mt-5 border-t border-border/60 pt-3">
            <p className="mb-2 flex items-baseline justify-between gap-3 text-xs">
              <span className="font-medium">New accounts, last {signups.length} days</span>
              <span className="text-muted-foreground">
                <CountUp value={sumDaily(signups)} />
              </span>
            </p>
            <Sparkline
              title={`New accounts over the last ${signups.length} days`}
              values={signups.map((day) => day.count)}
              labels={signups.map((day) => day.date)}
              formatLabel={formatDayLong}
              noun={['new account', 'new accounts']}
              color="hsl(var(--chart-waiting))"
            />
          </div>
        </motion.div>
      </motion.div>
    </SectionCard>
  );
}

function HealthRow({ label, up, icon: Icon }: { label: string; up: boolean; icon: LucideIcon }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <span className="flex items-center gap-2 text-sm">
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
        {label}
      </span>
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
          up ? 'bg-success-soft text-success' : 'bg-destructive/10 text-destructive',
        )}
      >
        <span className="relative flex size-2" aria-hidden="true">
          {up && (
            <span className="absolute inset-0 rounded-full bg-success animate-dot-breathe motion-reduce:hidden" />
          )}
          <span className={cn('relative size-2 rounded-full', up ? 'bg-success' : 'bg-destructive')} />
        </span>
        {up ? 'Up' : 'Down'}
      </span>
    </li>
  );
}

export function SystemHealthCard({ system }: { system: Platform['system'] }) {
  const queue = [
    { id: 'waiting', label: 'Waiting', value: system.queue.waiting },
    { id: 'active', label: 'Sending', value: system.queue.active },
    { id: 'delayed', label: 'Delayed', value: system.queue.delayed },
    { id: 'failed', label: 'Failed', value: system.queue.failed },
    { id: 'completed', label: 'Sent', value: system.queue.completed },
  ];
  const allUp = system.database === 'up' && system.redis === 'up';
  return (
    <SectionCard
      title="System health"
      description={allUp ? 'Everything is running.' : 'Something needs a look.'}
      action={
        <Button asChild variant="ghost" size="sm" className="-mr-2">
          <Link href="/admin/audit-log">
            Audit log
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      <ul className="divide-y divide-border/60" aria-label="Services">
        <HealthRow label="Database" up={system.database === 'up'} icon={Database} />
        <HealthRow label="Redis" up={system.redis === 'up'} icon={Server} />
        <li className="flex items-center justify-between gap-3 py-2.5">
          <span className="flex items-center gap-2 text-sm">
            <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" />
            Scheduled jobs
          </span>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
              system.schedulerEnabled ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground',
            )}
          >
            {system.schedulerEnabled ? (
              <CircleCheck className="size-3.5" aria-hidden="true" />
            ) : (
              <CircleX className="size-3.5" aria-hidden="true" />
            )}
            {system.schedulerEnabled ? 'On' : 'Off'}
          </span>
        </li>
      </ul>

      <div className="mt-4 border-t border-border/60 pt-4">
        <p className="text-xs font-medium">Publishing queue</p>
        <dl className="mt-3 grid grid-cols-5 gap-2">
          {queue.map((item) => (
            <div
              key={item.id}
              className="flex min-w-0 flex-col-reverse rounded-lg bg-muted/45 px-2 py-2 text-center"
            >
              <dt className="mt-1 truncate text-2xs text-muted-foreground">{item.label}</dt>
              <dd
                className={cn(
                  'text-lg font-semibold leading-none',
                  item.id === 'failed' && item.value > 0 && 'text-destructive',
                )}
              >
                <CountUp value={item.value} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </SectionCard>
  );
}
