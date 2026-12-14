'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CirclePause } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';
import { READ_ONLY_COPY } from '@/lib/labels';
import { durations, easings } from '@/lib/motion';
import { cn } from '@/lib/utils';

/** "Paused on 11 Dec 2026 by Maya." The name is left out once that account is gone. */
export function banSinceLine(bannedAt: string, byName: string | null | undefined): string {
  const by = byName?.trim();
  return `Paused on ${formatDate(bannedAt)}${by ? ` by ${by}` : ''}.`;
}

/**
 * Shown at the top of every page while the signed in account is banned. It is
 * calm on purpose: the person can still read everything, so the banner says
 * what is paused, when, by whom, and the moderator's own words if they left any.
 * It slides in when a ban arrives live and slides away when it is lifted.
 */
export function BanBanner({ className }: { className?: string }) {
  const { user } = useAuth();
  const bannedAt = user?.bannedAt ?? null;
  const message = user?.banReason?.trim() || null;

  return (
    <AnimatePresence>
      {bannedAt && (
        <motion.section
          key="ban-banner"
          role="status"
          aria-live="polite"
          aria-label="Your account is read only"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10, transition: { duration: durations.base, ease: easings.in } }}
          transition={{ duration: durations.slow, ease: easings.out }}
          className={cn(
            'relative overflow-hidden rounded-2xl border border-signal/35 bg-signal-soft/55 px-4 py-4 shadow-sm sm:px-5',
            className,
          )}
        >
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-signal/70" />
          <div className="flex gap-3.5">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-signal/15 text-signal">
              <CirclePause className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-sm font-medium leading-snug text-foreground text-pretty">
                  {READ_ONLY_COPY.banner}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <time dateTime={bannedAt}>{banSinceLine(bannedAt, user?.bannedBy?.name)}</time>
                </p>
              </div>
              {message && (
                <figure className="max-w-prose border-l-2 border-signal/50 pl-3">
                  <figcaption className="text-2xs text-muted-foreground">
                    Their message to you
                  </figcaption>
                  <blockquote className="mt-0.5 whitespace-pre-wrap font-serif text-[0.95rem] leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
                    {message}
                  </blockquote>
                </figure>
              )}
              <p className="text-xs text-muted-foreground">{READ_ONLY_COPY.hint}</p>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
