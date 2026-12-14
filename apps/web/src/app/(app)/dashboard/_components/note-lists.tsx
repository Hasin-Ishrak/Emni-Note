'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Eye, Heart, Lock, MessageSquare, Pencil, Share2 } from 'lucide-react';
import type { NoteSummaryDto } from '@emni/shared';
import { fadeRise, staggerContainer } from '@/lib/motion';
import { formatDateTime, relativeTime } from '@/lib/format';
import { lockReasonDescription, lockReasonLabel } from '@/lib/labels';
import { CountUp } from '@/components/motion/count-up';
import { CategoryBadge, StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { engagementOf } from './dashboard-format';
import { SectionCard } from './section-card';

function isLive(note: NoteSummaryDto): boolean {
  return note.status === 'PUBLISHED' && !note.hiddenAt;
}

/** Where "View" goes: the public page for live notes, the writer's own page otherwise. */
function viewHref(note: NoteSummaryDto): string {
  return isLive(note) ? `/notes/${note.id}` : `/dashboard/notes/${note.id}/edit`;
}

function Engagement({ note, className }: { note: NoteSummaryDto; className?: string }) {
  return (
    <span className={className}>
      <span className="inline-flex items-center gap-1">
        <Heart className="size-3.5" aria-hidden="true" />
        <CountUp value={note.likeCount} />
        <span className="sr-only">likes</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <MessageSquare className="size-3.5" aria-hidden="true" />
        <CountUp value={note.commentCount} />
        <span className="sr-only">comments</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <Share2 className="size-3.5" aria-hidden="true" />
        <CountUp value={note.shareCount} />
        <span className="sr-only">shares</span>
      </span>
    </span>
  );
}

function LockChip({ note }: { note: NoteSummaryDto }) {
  const label = lockReasonLabel(note.lockReason) || 'Stays as it is';
  const description = lockReasonDescription(note.lockReason) || 'This note stays as it is for now.';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border/80 px-2.5 text-2xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Lock className="size-3" aria-hidden="true" />
          {label}
          <span className="sr-only">. {description}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{description}</TooltipContent>
    </Tooltip>
  );
}

function RecentRow({ note }: { note: NoteSummaryDto }) {
  const live = isLive(note);
  return (
    <motion.li
      variants={fadeRise}
      className="group grid min-w-0 gap-3 rounded-xl px-3 py-3 transition-colors duration-200 hover:bg-muted/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="min-w-0">
        <Link
          href={viewHref(note)}
          title={note.title}
          className="block truncate rounded-sm font-serif text-[1.05rem] font-medium tracking-tight underline-offset-4 transition-colors hover:text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {note.title}
        </Link>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-2xs text-muted-foreground">
          <StatusBadge status={note.status} hiddenAt={note.hiddenAt} />
          <CategoryBadge category={note.category} />
          <time dateTime={note.updatedAt} title={formatDateTime(note.updatedAt)}>
            Updated {relativeTime(note.updatedAt)}
          </time>
          {live && <Engagement note={note} className="inline-flex items-center gap-3" />}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {!note.editable && !live && <LockChip note={note} />}
        {note.editable ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/notes/${note.id}/edit`} aria-label={`Edit ${note.title}`}>
              <Pencil aria-hidden="true" />
              Edit
            </Link>
          </Button>
        ) : (
          <Button asChild variant="ghost" size="sm">
            <Link href={viewHref(note)} aria-label={`View ${note.title}`}>
              <Eye aria-hidden="true" />
              View
            </Link>
          </Button>
        )}
      </div>
    </motion.li>
  );
}

export function RecentNotes({ notes }: { notes: readonly NoteSummaryDto[] }) {
  return (
    <SectionCard
      title="Recent notes"
      description="The last notes you touched, newest first."
      action={
        <Button asChild variant="ghost" size="sm" className="-mr-2">
          <Link href="/dashboard/posts">
            See all
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      }
      bodyClassName="-mx-3 mt-3"
    >
      {notes.length === 0 ? (
        <p className="px-3 text-sm text-muted-foreground">Nothing touched lately.</p>
      ) : (
        <motion.ul variants={staggerContainer(0.04)} className="divide-y divide-border/50">
          {notes.map((note) => (
            <RecentRow key={note.id} note={note} />
          ))}
        </motion.ul>
      )}
    </SectionCard>
  );
}

export function TopNotes({ notes }: { notes: readonly NoteSummaryDto[] }) {
  const ranked = [...notes].sort((a, b) => engagementOf(b) - engagementOf(a));
  const max = Math.max(1, ...ranked.map(engagementOf));

  return (
    <SectionCard
      title="Most read notes"
      description="Your live notes with the most likes, comments and shares."
    >
      {ranked.length === 0 ? (
        <EmptyState
          compact
          icon={Heart}
          title="No readers yet"
          description="Once a note goes live, the ones readers love most will show here."
          className="border-solid"
        />
      ) : (
        <motion.ol variants={staggerContainer(0.06)} className="space-y-4">
          {ranked.map((note, index) => {
            const score = engagementOf(note);
            return (
              <motion.li key={note.id} variants={fadeRise} className="flex min-w-0 gap-4">
                <span
                  className="mt-0.5 font-serif text-2xl font-medium leading-none text-muted-foreground/70"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/notes/${note.id}`}
                    className="block truncate rounded-sm font-serif text-[1.05rem] font-medium tracking-tight transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="sr-only">Number {index + 1}: </span>
                    {note.title}
                  </Link>
                  <span className="mt-2 block h-1 w-full rounded-full bg-muted" aria-hidden="true">
                    <motion.span
                      className="block h-full rounded-full bg-chart-live"
                      style={{ width: `${Math.max(4, (score / max) * 100)}%`, originX: 0 }}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.7, delay: 0.1 * index }}
                    />
                  </span>
                  <Engagement
                    note={note}
                    className="mt-2 flex items-center gap-4 text-xs text-muted-foreground"
                  />
                </div>
              </motion.li>
            );
          })}
        </motion.ol>
      )}
    </SectionCard>
  );
}
