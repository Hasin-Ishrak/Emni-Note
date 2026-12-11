'use client';

import { useRef } from 'react';
import { ArrowUp } from 'lucide-react';
import { gsap, motionTokens, useMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { newNotesLabel } from '@/lib/public-events';

interface NewNotesPillProps {
  /** New notes announced since the feed was loaded. 0 hides the pill. */
  count: number;
  onShow: () => void;
  className?: string;
}

/**
 * Soft pill that floats in at the top of the feed when new notes go live:
 * "5 new notes, show them". GSAP entrance, plain fade with reduced motion.
 */
export function NewNotesPill({ count, onShow, className }: NewNotesPillProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const visible = count > 0;

  useMotion(
    ({ reduced }) => {
      const element = ref.current;
      if (!element || !visible) return;
      if (reduced) {
        gsap.set(element, { autoAlpha: 1, y: 0, scale: 1 });
        return;
      }
      gsap.fromTo(
        element,
        { autoAlpha: 0, y: -14, scale: 0.94 },
        {
          autoAlpha: 1,
          y: 0,
          scale: 1,
          duration: motionTokens.duration,
          ease: 'back.out(1.6)',
          clearProps: 'transform',
        },
      );
    },
    { dependencies: [visible] },
  );

  if (!visible) return null;

  return (
    <div className={cn('pointer-events-none sticky top-20 z-30 flex justify-center', className)}>
      <button
        ref={ref}
        type="button"
        onClick={onShow}
        aria-live="polite"
        className="pointer-events-auto inline-flex min-h-10 items-center gap-2 rounded-full border border-brand/30 bg-card/95 px-4 py-2 text-sm font-medium text-foreground shadow-lift backdrop-blur-md transition-colors hover:border-brand/60 hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="relative flex size-2" aria-hidden="true">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand/50 motion-reduce:animate-none" />
          <span className="relative inline-flex size-2 rounded-full bg-brand" />
        </span>
        {newNotesLabel(count)}, show {count === 1 ? 'it' : 'them'}
        <ArrowUp className="size-3.5 text-brand" aria-hidden="true" />
      </button>
    </div>
  );
}
