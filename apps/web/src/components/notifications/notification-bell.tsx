'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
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
import { bellRing, fadeRise, popIn, staggerContainer } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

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
    <motion.li variants={fadeRise} className="relative px-4 py-3">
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
    </motion.li>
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

  // Ring the bell and pop the badge when something new lands. The first
  // count after loading is history, not news, so it stays still.
  const bell = useAnimationControls();
  const badge = useAnimationControls();
  const previousUnread = useRef<number | null>(null);
  useEffect(() => {
    const previous = previousUnread.current;
    previousUnread.current = unread;
    if (previous === null || unread <= previous) return;
    void bell.start(bellRing);
    void badge.start({ scale: [1, 1.3, 1], transition: { duration: 0.32 } });
  }, [unread, bell, badge]);

  if (!user) return null;

  const label =
    unread > 0
      ? `Announcements, ${unread} unread`
      : 'Announcements, nothing new';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={label}
              className={cn('relative', className)}
            >
              <motion.span animate={bell} className="origin-bell inline-flex">
                <Bell className="size-[1.1rem]" aria-hidden="true" />
              </motion.span>
              <AnimatePresence>
                {unread > 0 && (
                  <motion.span
                    key="badge"
                    aria-hidden="true"
                    variants={popIn}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    className="absolute right-1 top-1.5"
                  >
                    <motion.span
                      animate={badge}
                      className="relative flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-brand px-1 text-[0.625rem] font-semibold leading-none text-brand-foreground ring-2 ring-background"
                    >
                      <span className="absolute inset-0 rounded-full bg-brand/60 animate-dot-breathe motion-reduce:hidden" />
                      <span className="relative">
                        {unread > 9 ? '9+' : <CountUp value={unread} duration={0.4} />}
                      </span>
                    </motion.span>
                  </motion.span>
                )}
              </AnimatePresence>
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Notifications</TooltipContent>
      </Tooltip>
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
            className="-mr-1 shrink-0"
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
          <motion.ul
            variants={staggerContainer(0.04)}
            initial="hidden"
            animate="show"
            className="max-h-[min(26rem,70vh)] divide-y divide-border/60 overflow-y-auto overscroll-contain scroll-slim"
          >
            {items.map((item) => (
              <AnnouncementItem
                key={item.id}
                item={item}
                unread={isUnread(item, readAt)}
                onNavigate={() => setOpen(false)}
              />
            ))}
          </motion.ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
