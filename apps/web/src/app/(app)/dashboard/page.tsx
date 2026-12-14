'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Hourglass } from 'lucide-react';
import { getDashboardOverview } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';
import { staggerContainer } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import {
  deskSummary,
  firstName,
  formatToday,
  greetingFor,
} from './_components/dashboard-format';
import { DashboardSkeleton, ReaderPanel, WelcomePanel } from './_components/dashboard-states';
import { ModerationCard } from './_components/moderation-panel';
import { RecentNotes } from './_components/note-lists';
import { GRID_GAP } from './_components/section-card';
import { AttentionStrip, StatCards } from './_components/stat-cards';
import { SystemCard } from './_components/system-card';
import { ActivityCard, TrustCard } from './_components/writing-cards';
import { WriteNoteButton } from './_components/write-note-button';
import { UnfinishedNotes } from './queue/_components/unfinished-notes';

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
  const isNewWriter = writing !== null && writing.notes.total === 0;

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
          writing ? (
            <>
              <Button asChild variant="outline">
                <Link href="/dashboard/queue">
                  <Hourglass aria-hidden="true" />
                  Waiting room
                </Link>
              </Button>
              <WriteNoteButton blocked={banned} />
            </>
          ) : undefined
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
          className={cn('flex flex-col', GRID_GAP)}
          aria-busy={overview.isFetching}
        >
          {!writing && !data.moderation && <ReaderPanel />}

          {isNewWriter && <WelcomePanel blocked={banned} />}

          {writing && !isNewWriter && (
            <>
              <AttentionStrip writing={writing} />
              <StatCards writing={writing} />
              <UnfinishedNotes readOnly={banned} />

              <div className={cn('grid grid-cols-1 lg:grid-cols-3', GRID_GAP)}>
                <div className="flex min-w-0 lg:col-span-2">
                  <ActivityCard writing={writing} />
                </div>
                <div className={cn('flex min-w-0 flex-col', GRID_GAP)}>
                  <TrustCard writing={writing} role={role} />
                  <div className="flex min-w-0 flex-1">
                    <RecentNotes notes={writing.recent} />
                  </div>
                </div>
              </div>
            </>
          )}

          {(data.moderation || data.platform) && (
            <div
              className={cn(
                'grid grid-cols-1',
                data.moderation && data.platform && 'lg:grid-cols-2',
                GRID_GAP,
              )}
            >
              {data.moderation && (
                <ModerationCard
                  moderation={data.moderation}
                  now={now.getTime()}
                  wide={!data.platform}
                />
              )}
              {data.platform && <SystemCard platform={data.platform} />}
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
