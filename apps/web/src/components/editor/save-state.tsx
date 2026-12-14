'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { savedLabel } from './composer-state';

interface SaveStateProps {
  saving: boolean;
  dirty: boolean;
  /** Drafts save themselves: unsaved words are only a moment from saved. */
  autosave?: boolean;
  /** The last quiet save did not go through. */
  failed?: boolean;
  /** When the note was last saved, or null for a note that was never saved. */
  savedAt: string | null;
  className?: string;
}

/**
 * "Saved 2 min ago" or "Unsaved changes" with a gentle pulse. The visible time
 * ticks quietly; screen readers only hear when the state itself changes.
 */
export function SaveState({
  saving,
  dirty,
  autosave = false,
  failed = false,
  savedAt,
  className,
}: SaveStateProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!savedAt || dirty) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [savedAt, dirty]);

  const dirtyLabel = failed
    ? 'Not saved. Trying again as you write.'
    : autosave
      ? 'Saving as you write'
      : 'Unsaved changes';
  const idleLabel = autosave ? 'Saves as you write' : 'Not saved yet';
  const spoken = saving ? 'Saving' : dirty ? dirtyLabel : savedAt ? 'Saved' : idleLabel;

  return (
    <p className={cn('inline-flex min-w-0 items-center gap-2 text-xs', className)}>
      <span className="sr-only" role="status" aria-live="polite">
        {spoken}
      </span>
      {saving ? (
        <>
          <Loader2
            className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span className="text-muted-foreground" aria-hidden="true">
            Saving…
          </span>
        </>
      ) : dirty ? (
        <>
          <span className="relative flex size-2 shrink-0" aria-hidden="true">
            <span className="absolute inset-0 animate-ping rounded-full bg-signal/50 [animation-duration:2s] motion-reduce:hidden" />
            <span className="relative size-2 rounded-full bg-signal" />
          </span>
          <span className="font-medium text-foreground/85" aria-hidden="true">
            {dirtyLabel}
          </span>
        </>
      ) : savedAt ? (
        <>
          <Check className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
          <span className="truncate text-muted-foreground" aria-hidden="true">
            {savedLabel(savedAt, now)}
          </span>
        </>
      ) : (
        <>
          <span
            className="size-2 shrink-0 rounded-full border border-muted-foreground/50"
            aria-hidden="true"
          />
          <span className="text-muted-foreground" aria-hidden="true">
            {idleLabel}
          </span>
        </>
      )}
    </p>
  );
}
