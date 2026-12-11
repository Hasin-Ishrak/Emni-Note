'use client';

import { useRef } from 'react';
import { countUp, useMotion } from '@/lib/motion';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';

interface CountUpProps {
  value: number;
  className?: string;
  /** Seconds. */
  duration?: number;
  format?: (value: number) => string;
}

/**
 * A number that counts up from its previous value. Screen readers get the
 * final value straight away; the animated text is hidden from them.
 */
export function CountUp({ value, className, duration, format }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  // The number currently on screen, so a new value counts on from there.
  const shown = useRef(0);
  const display = format ?? ((next: number) => formatCount(Math.round(next)));

  useMotion(
    ({ reduced }) => {
      countUp(ref.current, value, {
        reduced,
        from: shown.current,
        duration,
        format: display,
        onUpdate: (current) => {
          shown.current = current;
        },
      });
    },
    { dependencies: [value] },
  );

  return (
    <span className={cn('tabular', className)}>
      <span ref={ref} aria-hidden="true">
        {display(value)}
      </span>
      <span className="sr-only">{display(value)}</span>
    </span>
  );
}
