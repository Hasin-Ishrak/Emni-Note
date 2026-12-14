'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, Eye, History, Pencil } from 'lucide-react';
import type { NoteSummaryDto } from '@emni/shared';
import { fadeRise, staggerContainer } from '@/lib/motion';
import { formatDateTime, relativeTime } from '@/lib/format';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SectionCard } from './section-card';

/** Rows shown on the dashboard. The full list is one click away. */
export const RECENT_LIMIT = 4;

function isLive(note: NoteSummaryDto): boolean {
  return note.status === 'PUBLISHED' && !note.hiddenAt;
}

/** Where "View" goes: the public page for live notes, the writer's own page otherwise. */
function viewHref(note: NoteSummaryDto): string {
  return isLive(note) ? `/notes/${note.id}` : `/dashboard/notes/${note.id}/edit`;
}

function RecentRow({ note }: { note: NoteSummaryDto }) {
  const href = note.editable ? `/dashboard/notes/${note.id}/edit` : viewHref(note);
  return (
    <motion.li
      variants={fadeRise}
      className="flex min-h-[4.25rem] min-w-0 items-center gap-3 py-2.5"
    >
      <div className="min-w-0 flex-1">
        <Link
          href={viewHref(note)}
          title={note.title}
          className="block truncate rounded-sm text-sm font-medium underline-offset-4 transition-colors hover:text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {note.title}
        </Link>
        <div className="mt-1.5 flex min-w-0 items-center gap-2 text-2xs text-muted-foreground">
          <StatusBadge status={note.status} hiddenAt={note.hiddenAt} className="shrink-0" />
          <time
            dateTime={note.updatedAt}
            title={formatDateTime(note.updatedAt)}
            className="truncate"
          >
            {relativeTime(note.updatedAt)}
          </time>
        </div>
      </div>
      <Button asChild variant={note.editable ? 'outline' : 'ghost'} size="sm" className="shrink-0">
        <Link href={href} aria-label={`${note.editable ? 'Edit' : 'View'} ${note.title}`}>
          {note.editable ? <Pencil aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {note.editable ? 'Edit' : 'View'}
        </Link>
      </Button>
    </motion.li>
  );
}

export function RecentNotes({ notes }: { notes: readonly NoteSummaryDto[] }) {
  const shown = notes.slice(0, RECENT_LIMIT);
  return (
    <SectionCard
      title="Recent notes"
      icon={History}
      action={
        <Button asChild variant="ghost" size="sm" className="-mr-2">
          <Link href="/dashboard/posts">
            See all
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      }
      bodyClassName="mt-2"
    >
      {shown.length === 0 ? (
        <EmptyState
          compact
          icon={History}
          title="Nothing touched lately"
          description="Notes you write or change will show here."
          className="flex-1 justify-center border-solid bg-muted/30"
        />
      ) : (
        <motion.ul variants={staggerContainer(0.04)} className="divide-y divide-border/60">
          {shown.map((note) => (
            <RecentRow key={note.id} note={note} />
          ))}
        </motion.ul>
      )}
    </SectionCard>
  );
}
