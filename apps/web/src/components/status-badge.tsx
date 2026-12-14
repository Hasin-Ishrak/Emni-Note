'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import type { NoteCategory, NoteStatus } from '@emni/shared';
import { Badge, badgeVariants } from '@/components/ui/badge';
import { categoryLabel, categoryLongLabel, statusLabel } from '@/lib/labels';
import { springs } from '@/lib/motion';
import { cn } from '@/lib/utils';

type BadgeTone = 'outline' | 'secondary' | 'info' | 'warning' | 'success' | 'destructive' | 'muted';

const STATUS_VARIANTS: Record<string, BadgeTone> = {
  DRAFT: 'outline',
  QUEUED: 'secondary',
  PUBLISHING: 'info',
  PENDING_REVIEW: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'destructive',
  FAILED: 'destructive',
  HIDDEN: 'muted',
};

const DOT_CLASSES: Record<string, string> = {
  DRAFT: 'bg-muted-foreground',
  QUEUED: 'bg-secondary-foreground/60',
  PUBLISHING: 'animate-soft-pulse bg-signal',
  PENDING_REVIEW: 'bg-signal',
  PUBLISHED: 'bg-brand',
  REJECTED: 'bg-destructive',
  FAILED: 'bg-destructive',
  HIDDEN: 'bg-muted-foreground/70',
};

/**
 * Counts real changes of `value` (not the first render), so a badge can pop
 * once when its state flips and stay still otherwise.
 */
function useFlips(value: string): number {
  const [seen, setSeen] = useState({ value, flips: 0 });
  if (seen.value !== value) setSeen({ value, flips: seen.flips + 1 });
  return seen.value === value ? seen.flips : seen.flips + 1;
}

interface StatusBadgeProps {
  status: NoteStatus;
  /** When set, the note is hidden by a moderator and shows "Hidden". */
  hiddenAt?: string | null;
  className?: string;
}

/** A note's status. It pops once when the status changes while on screen. */
export function StatusBadge({ status, hiddenAt, className }: StatusBadgeProps) {
  const key = hiddenAt ? 'HIDDEN' : status;
  const flips = useFlips(key);
  const isLive = key === 'PUBLISHING';
  return (
    <motion.span
      key={flips}
      initial={flips > 0 ? { scale: 0.72, opacity: 0.5 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={springs.pop}
      className={cn(
        badgeVariants({ variant: STATUS_VARIANTS[key] ?? 'outline' }),
        'gap-1.5',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn('size-1.5 shrink-0 rounded-full', DOT_CLASSES[key] ?? 'bg-muted-foreground')}
      />
      <span className="truncate">{statusLabel(status, hiddenAt)}</span>
      {isLive && <span className="sr-only">, in progress</span>}
    </motion.span>
  );
}

/**
 * "Being reviewed": a moderator has the note open right now. Pops in when the
 * claim arrives; the dot breathes softly (still under reduced motion).
 */
export function InReviewBadge({
  label = 'Being reviewed',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <motion.span
      initial={{ scale: 0.7, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={springs.pop}
      className={cn(badgeVariants({ variant: 'warning' }), 'gap-1.5', className)}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-signal motion-safe:animate-soft-pulse"
      />
      <span className="truncate">{label}</span>
    </motion.span>
  );
}

export function CategoryBadge({
  category,
  className,
}: {
  category: NoteCategory;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn('border-border/80 text-muted-foreground', className)}>
      {categoryLabel(category)}
    </Badge>
  );
}

/** "PENDING_REVIEW" → "In review". Prefer statusLabel from @/lib/labels in new code. */
export const noteStatusLabel = (status: NoteStatus): string => statusLabel(status);

/** "DAILY" → "Daily note", "LONG_TERM" → "Long read". */
export const noteCategoryLabel = (category: NoteCategory): string => categoryLongLabel(category);
