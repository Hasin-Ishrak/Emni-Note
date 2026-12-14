'use client';

import Link from 'next/link';
import { ArrowRight, Server } from 'lucide-react';
import type { DashboardOverviewDto } from '@emni/shared';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';
import { CardFooter, MetricTile, SectionCard, StatusDot } from './section-card';

type Platform = NonNullable<DashboardOverviewDto['platform']>;

function ServiceRow({ label, ok, state }: { label: string; ok: boolean; state: string }) {
  return (
    <li className="flex min-w-0 items-center gap-2">
      <span className="truncate">{label}</span>
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-1.5 font-medium',
          ok ? 'text-success' : 'text-destructive',
        )}
      >
        <StatusDot ok={ok} />
        {state}
      </span>
    </li>
  );
}

/** Admins only: the moving parts at a glance, and the people on Emni in one line. */
export function SystemCard({ platform }: { platform: Platform }) {
  const { system, users } = platform;
  const dbUp = system.database === 'up';
  const redisUp = system.redis === 'up';
  const failed = system.queue.failed;
  const people = `${formatCount(users.total)} ${users.total === 1 ? 'person' : 'people'} on Emni, ${formatCount(users.trusted)} trusted, ${formatCount(users.banned)} read only.`;

  return (
    <SectionCard title="System" icon={Server}>
      <dl className="grid grid-cols-2 gap-3">
        <div className="col-span-2 flex min-h-[5.5rem] min-w-0 flex-col justify-between gap-2 rounded-xl bg-muted/45 p-3.5">
          <dt className="truncate text-xs text-muted-foreground">Services</dt>
          <dd className="min-w-0">
            <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm" aria-label="Services">
              <ServiceRow label="Database" ok={dbUp} state={dbUp ? 'Up' : 'Down'} />
              <ServiceRow label="Redis" ok={redisUp} state={redisUp ? 'Up' : 'Down'} />
              <ServiceRow
                label="Scheduler"
                ok={system.schedulerEnabled}
                state={system.schedulerEnabled ? 'On' : 'Off'}
              />
            </ul>
          </dd>
        </div>
        <MetricTile label="Queue waiting" hint={`${formatCount(system.queue.active)} sending now`}>
          <CountUp value={system.queue.waiting} />
        </MetricTile>
        <MetricTile
          label="Failed sends"
          hint={failed > 0 ? 'Needs a look' : 'Nothing failed'}
          className={cn(failed > 0 && 'bg-destructive/5')}
        >
          <span className={cn(failed > 0 && 'text-destructive')}>
            <CountUp value={failed} />
          </span>
        </MetricTile>
      </dl>
      <CardFooter text={people}>
        <Button asChild variant="ghost" size="sm" className="-mr-2">
          <Link href="/admin/audit-log">
            Audit log
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardFooter>
    </SectionCard>
  );
}
