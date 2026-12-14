'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Hourglass } from 'lucide-react';
import { getDashboardOverview } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';
import { staggerContainer } from '@/lib/motion';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import {
  deskSummary,
  firstName,
  formatToday,
  greetingFor,
} from './_components/dashboard-format';
import { DashboardSkeleton, WelcomePanel } from './_components/dashboard-states';
import { ModerationPanel } from './_components/moderation-panel';
import { RecentNotes, TopNotes } from './_components/note-lists';
import { PlatformPanel, SystemHealthCard } from './_components/platform-panel';
import { QuickLinks } from './_components/quick-links';
import { AttentionRow, StatLedger } from './_components/stat-ledger';
import {
  ActivityCard,
  EngagementCard,
  StatusCard,
  TrustCard,
} from './_components/writing-cards';
import { WriteNoteButton } from './_components/write-note-button';

export default function DashboardPage() {
  const { user } = useAuth();
  const banned = Boolean(user?.bannedAt);

  const overview = useQuery({
    queryKey: queryKeys.dashboardOverview,
    queryFn: ({ signal }) => getDashboardOverview(signal),
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const now = new Date();
  const data = overview.data;
  const writing = data?.writing ?? null;
  const role = data?.role ?? user?.role ?? 'AUTHOR';
  const name = firstName(user?.name);

  const description = writing
    ? deskSummary({
        live: writing.notes.byStatus.PUBLISHED ?? 0,
        review: writing.notes.byStatus.PENDING_REVIEW ?? 0,
        waiting: writing.queue.waiting,
        drafts: writing.notes.byStatus.DRAFT ?? 0,
        failed: writing.notes.byStatus.FAILED ?? 0,
      })
    : 'A calm overview of your writing, your readers and the desk.';

  return (
    <div>
      <PageHeader
        label={formatToday(now)}
        title={`${greetingFor(now.getHours())}${name ? `, ${name}` : ''}.`}
        description={description}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard/queue">
                <Hourglass aria-hidden="true" />
                Open waiting room
              </Link>
            </Button>
            <WriteNoteButton blocked={banned} />
          </>
        }
      />

      {overview.isPending ? (
        <DashboardSkeleton />
      ) : overview.isError && !data ? (
        <QueryError error={overview.error} onRetry={() => void overview.refetch()} />
      ) : data ? (
        <motion.div
          variants={staggerContainer(0.06)}
          initial="hidden"
          animate="show"
          className="space-y-6"
          aria-busy={overview.isFetching}
        >
          {writing && writing.notes.total === 0 ? (
            <>
              <WelcomePanel blocked={banned} />
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <TrustCard writing={writing} role={role} />
                </div>
                <div className="lg:col-span-7">
                  <QuickLinks role={role} overview={data} />
                </div>
              </div>
            </>
          ) : writing ? (
            <>
              <StatLedger writing={writing} />
              <AttentionRow writing={writing} />

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-8">
                  <ActivityCard writing={writing} />
                </div>
                <div className="grid min-w-0 gap-6 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
                  <TrustCard writing={writing} role={role} />
                  <EngagementCard writing={writing} />
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-5">
                  <StatusCard writing={writing} />
                </div>
                <div className="min-w-0 lg:col-span-7">
                  <RecentNotes notes={writing.recent} />
                </div>
              </div>
            </>
          ) : null}

          {data.moderation && (
            <ModerationPanel moderation={data.moderation} now={now.getTime()} />
          )}

          {data.platform && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-8">
                <PlatformPanel platform={data.platform} />
              </div>
              <div className="min-w-0 lg:col-span-4">
                <SystemHealthCard system={data.platform.system} />
              </div>
            </div>
          )}

          {writing && writing.notes.total > 0 && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-7">
                <TopNotes notes={writing.top} />
              </div>
              <div className="min-w-0 lg:col-span-5">
                <QuickLinks role={role} overview={data} />
              </div>
            </div>
          )}

          {overview.isError && (
            <p className="text-xs text-muted-foreground" role="status">
              These numbers could not refresh just now. They will try again shortly.
            </p>
          )}
        </motion.div>
      ) : null}
    </div>
  );
}
