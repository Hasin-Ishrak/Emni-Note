'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { CirclePause } from 'lucide-react';
import { springs } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { badgeVariants } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { banMessageLine, banStatusLine, type BanState } from './ban-rules';

/**
 * "Active", or "Banned 11 Dec 2026 by Maya" with the moderator's message in a
 * tooltip. The badge pops once when the state flips, so a ban is noticed.
 */
export function BanStatus({
  user,
  className,
}: {
  user: BanState & { banReason?: string | null };
  className?: string;
}) {
  const banned = Boolean(user.bannedAt);
  // Count flips (not the first render) so the pop only plays on a real change.
  const [seen, setSeen] = useState({ banned, flips: 0 });
  if (seen.banned !== banned) setSeen({ banned, flips: seen.flips + 1 });

  const line = banStatusLine(user);
  const badge = (
    <motion.span
      key={seen.flips}
      initial={seen.flips > 0 ? { scale: 0.7, opacity: 0.4 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={springs.pop}
      className={cn(
        badgeVariants({ variant: banned ? 'destructive' : 'muted' }),
        'max-w-[15rem]',
        className,
      )}
    >
      {banned ? (
        <CirclePause aria-hidden="true" />
      ) : (
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand" />
      )}
      <span className="truncate">{line}</span>
    </motion.span>
  );

  if (!banned) return badge;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex max-w-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          aria-label={`${line}. ${banMessageLine(user.banReason)}`}
        >
          {badge}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-xs whitespace-pre-wrap">
        {banMessageLine(user.banReason)}
      </TooltipContent>
    </Tooltip>
  );
}
