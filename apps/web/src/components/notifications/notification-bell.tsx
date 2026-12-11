'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Bell, CheckCheck, Feather } from 'lucide-react';
import { getRecentAnnouncements } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDateTime, relativeTime } from '@/lib/format';
import {
  isUnread,
  mergeAnnouncements,
  newNotesLabel,
  useAnnouncements,
  usePublicEvents,
  type Announcement,
} from '@/lib/public-events';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export const announcementKeys = {
  recent: ['announcements', 'recent'] as const,
};

function AnnouncementItem({
  item,
  unread,
  onNavigate,
}: {
  item: Announcement;
  unread: boolean;
  onNavigate?: () => void;
}) {
  const more = Math.max(0, item.count - item.notes.length);
  return (
    <li className="relative px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span
            aria-hidden="true"
            className={cn(
              'size-1.5 shrink-0 rounded-full transition-colors',
              unread ? 'bg-brand' : 'bg-transparent',
            )}
          />
          {newNotesLabel(item.count)} on the desk
          {unread && <span className="sr-only">, unread</span>}
        </p>
        <time
          dateTime={item.at}
          title={formatDateTime(item.at)}
          className="shrink-0 text-2xs text-muted-foreground"
        >
          {relativeTime(item.at)}
        </time>
      </div>
      <ul className="mt-1.5 space-y-0.5 pl-3.5">
        {item.notes.map((note) => (
          <li key={note.id} className="min-w-0">
            <Link
              href={`/notes/${note.id}`}
              onClick={onNavigate}
              className="group block min-w-0 rounded-md py-1 text-sm leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="block truncate font-serif text-[0.95rem] group-hover:text-brand">
                {note.title}
              </span>
              <span className="block truncate text-2xs text-muted-foreground">
                by {note.authorName}
              </span>
            </Link>
          </li>
        ))}
        {more > 0 && (
          <li className="pt-0.5 text-2xs text-muted-foreground">
            and {more === 1 ? 'one more' : `${more} more`} on the feed
          </li>
        )}
      </ul>
    </li>
  );
}

/**
 * Bell with recent announcements (new notes gone live). Shows nothing when
 * signed out. Opens the shared public stream while mounted.
 */
export function NotificationBell({ className }: { className?: string }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [open, setOpen] = useState(false);

  usePublicEvents(userId);
  const { items, readAt, unread, markAllRead } = useAnnouncements();

  const recent = useQuery({
    queryKey: [...announcementKeys.recent, userId],
    queryFn: ({ signal }) => getRecentAnnouncements(20, signal),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (recent.data) mergeAnnouncements(recent.data);
  }, [recent.data]);

  if (!user) return null;

  const label =
    unread > 0
      ? `Announcements, ${unread} unread`
      : 'Announcements, nothing new';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className={cn('relative', className)}>
          <Bell className="size-[1.1rem]" aria-hidden="true" />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute right-2.5 top-2.5 flex size-2.5 items-center justify-center"
            >
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand/50 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-brand ring-2 ring-background" />
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[min(22rem,92vw)] p-0">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
          <div className="min-w-0">
            <p className="font-serif text-lg font-medium leading-tight">New on the desk</p>
            <p className="text-2xs text-muted-foreground">
              {unread > 0
                ? `${unread === 1 ? 'One update' : `${unread} updates`} you have not seen`
                : 'You are all caught up'}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={markAllRead}
            disabled={unread === 0}
            className="shrink-0"
          >
            <CheckCheck aria-hidden="true" />
            Mark all as read
          </Button>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <Feather className="size-5 text-brand" aria-hidden="true" />
            <p className="font-serif text-base font-medium">All quiet for now.</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {recent.isPending
                ? 'Looking for news…'
                : 'When new notes go live, a short word about them will land here.'}
            </p>
          </div>
        ) : (
          <ul className="max-h-[min(26rem,70vh)] divide-y divide-border/60 overflow-y-auto overscroll-contain scroll-slim">
            {items.map((item) => (
              <AnnouncementItem
                key={item.id}
                item={item}
                unread={isUnread(item, readAt)}
                onNavigate={() => setOpen(false)}
              />
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
