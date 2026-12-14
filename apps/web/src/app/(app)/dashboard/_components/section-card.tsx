'use client';

import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { fadeRise } from '@/lib/motion';
import { cn } from '@/lib/utils';

/** Shared shape tokens, so every dashboard card lines up with its neighbours. */
export const CARD_PADDING = 'p-5 sm:p-6';
export const GRID_GAP = 'gap-4 sm:gap-6';

interface SectionCardProps {
  title: string;
  /** A small icon beside the title. Every card uses the same size. */
  icon?: LucideIcon;
  description?: ReactNode;
  /** A link or button at the top right. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

/**
 * The dashboard's card: one radius, one padding, one header style. It stretches to
 * the height of its grid cell so neighbours in a row always line up, and
 * fades up as part of the page stagger.
 */
export function SectionCard({
  title,
  icon: Icon,
  description,
  action,
  children,
  className,
  bodyClassName,
}: SectionCardProps) {
  const titleId = useId();
  return (
    <motion.section
      variants={fadeRise}
      aria-labelledby={titleId}
      className={cn('panel flex w-full min-w-0 flex-col', CARD_PADDING, className)}
    >
      <header className="flex min-h-9 min-w-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon && (
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted/70 text-muted-foreground"
              aria-hidden="true"
            >
              <Icon className="size-4" />
            </span>
          )}
          <h2 id={titleId} className="truncate font-serif text-lg font-medium tracking-tight">
            {title}
          </h2>
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </header>
      {description && (
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
      )}
      <div className={cn('mt-4 flex min-w-0 flex-1 flex-col', bodyClassName)}>{children}</div>
    </motion.section>
  );
}

interface MetricTileProps {
  label: string;
  /** The big figure: a number (counted up) or a short word. */
  children: ReactNode;
  /** One quiet line under the figure. */
  hint?: ReactNode;
  className?: string;
}

/** A small figure inside a card. All tiles share one height and radius. */
export function MetricTile({ label, children, hint, className }: MetricTileProps) {
  return (
    <div
      className={cn(
        'flex min-h-[5.5rem] min-w-0 flex-col justify-between gap-2 rounded-xl bg-muted/45 p-3.5',
        className,
      )}
    >
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0">
        <div className="truncate text-2xl font-semibold leading-none tracking-tight">
          {children}
        </div>
        {hint && <div className="mt-1.5 truncate text-2xs text-muted-foreground">{hint}</div>}
      </dd>
    </div>
  );
}

/** The quiet last line of a card: a short note on the left, one action on the right. */
export function CardFooter({ text, children }: { text: ReactNode; children?: ReactNode }) {
  return (
    <div className="mt-auto pt-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 pt-4">
        <p className="min-w-0 text-xs leading-relaxed text-muted-foreground">{text}</p>
        {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
      </div>
    </div>
  );
}

/** A coloured status dot that breathes softly while things are fine. */
export function StatusDot({ ok }: { ok: boolean }) {
  return (
    <span className="relative flex size-2.5 shrink-0" aria-hidden="true">
      {ok && (
        <span className="absolute inset-0 rounded-full bg-success animate-dot-breathe motion-reduce:hidden" />
      )}
      <span className={cn('relative size-2.5 rounded-full', ok ? 'bg-success' : 'bg-destructive')} />
    </span>
  );
}
