'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Eye, Lock, PenLine } from 'lucide-react';
import type { NoteLockReason } from '@emni/shared';
import {
  NOTE_IN_REVIEW_LINE,
  NOTE_POLISH_HINT,
  lockReasonDescription,
  lockReasonLabel,
} from '@/lib/labels';
import { durations, easings } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { InReviewBadge } from '@/components/status-badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { NoteActions } from '../_lib/note-actions';

/** Small lock chip with the reason; the tooltip says what the writer can still do. */
export function LockChip({ reason, className }: { reason: NoteLockReason; className?: string }) {
  const label = lockReasonLabel(reason);
  const description = lockReasonDescription(reason);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${label}. ${description}`}
          className={cn(
            'inline-flex max-w-full items-center gap-1 rounded-full border border-border/80 bg-muted/50 px-2 py-0.5 text-2xs font-medium text-muted-foreground transition-colors duration-200 hover:border-foreground/25 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
        >
          <Lock className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start">
        {description}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The one line under a note's title that says where editing stands: being
 * reviewed, still open to polish, or locked and why. Nothing for a plain draft.
 */
export function NoteStateLine({
  actions,
  className,
}: {
  actions: NoteActions;
  className?: string;
}) {
  const content = actions.inReview ? (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${NOTE_IN_REVIEW_LINE}. ${lockReasonDescription('IN_REVIEW')}`}
          className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <InReviewBadge />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start">
        {`${NOTE_IN_REVIEW_LINE}. You will hear back soon.`}
      </TooltipContent>
    </Tooltip>
  ) : actions.polish ? (
    <span className="inline-flex items-center gap-1 text-2xs text-brand">
      <PenLine className="size-3 shrink-0" aria-hidden="true" />
      {NOTE_POLISH_HINT}
    </span>
  ) : actions.lock ? (
    <LockChip reason={actions.lock} />
  ) : null;

  const key = actions.inReview ? 'review' : actions.polish ? 'polish' : (actions.lock ?? 'none');
  return (
    <AnimatePresence mode="wait" initial={false}>
      {content && (
        <motion.span
          key={key}
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: durations.fast } }}
          transition={{ duration: durations.base, ease: easings.out }}
          className={cn('flex min-w-0', className)}
        >
          {content}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** The fuller panel in the detail sheet: what is happening and what the writer can do. */
export function NoteStatePanel({ actions }: { actions: NoteActions }) {
  if (actions.inReview) {
    return (
      <StatePanel tone="signal" icon={<Eye className="size-4" aria-hidden="true" />}>
        <p className="font-medium">{NOTE_IN_REVIEW_LINE}.</p>
        <p className="mt-0.5 text-muted-foreground">
          It stays as it is while they read. You can still preview it or delete it, and you will
          hear back soon.
        </p>
      </StatePanel>
    );
  }
  if (actions.polish) {
    return (
      <StatePanel tone="brand" icon={<PenLine className="size-4" aria-hidden="true" />}>
        <p className="font-medium">Waiting for a moderator.</p>
        <p className="mt-0.5 text-muted-foreground">{NOTE_POLISH_HINT}.</p>
      </StatePanel>
    );
  }
  if (actions.lock) {
    return (
      <StatePanel tone="muted" icon={<Lock className="size-4" aria-hidden="true" />}>
        <p className="font-medium">{lockReasonLabel(actions.lock)}.</p>
        <p className="mt-0.5 text-muted-foreground">{lockReasonDescription(actions.lock)}</p>
      </StatePanel>
    );
  }
  return null;
}

function StatePanel({
  tone,
  icon,
  children,
}: {
  tone: 'signal' | 'brand' | 'muted';
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: durations.slow, ease: easings.out }}
      role="status"
      className={cn(
        'flex gap-3 rounded-xl border p-3 text-sm leading-relaxed',
        tone === 'signal' && 'border-signal/35 bg-signal-soft/45',
        tone === 'brand' && 'border-brand/25 bg-brand-soft/50',
        tone === 'muted' && 'border-border bg-muted/40',
      )}
    >
      <span
        className={cn(
          'mt-0.5 shrink-0',
          tone === 'signal' && 'text-signal',
          tone === 'brand' && 'text-brand',
          tone === 'muted' && 'text-muted-foreground',
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">{children}</div>
    </motion.div>
  );
}
