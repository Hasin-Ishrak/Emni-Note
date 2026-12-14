'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatCount } from '@/lib/format';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { countAt, countDuration, countStart, roundForDisplay } from './count-up-logic';

interface CountUpProps {
  value: number;
  className?: string;
  /** Seconds. Defaults to 0.8 to 1.2 seconds, depending on the distance. */
  duration?: number;
  format?: (value: number) => string;
}

// useLayoutEffect warns during server rendering; the client needs it to set
// the reduced motion value before the first paint.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const defaultFormat = (next: number) => formatCount(Math.round(next));

/**
 * A number that counts. The first time it scrolls into view it counts from 1
 * up to `value` (0 and 1 show as they are). When `value` changes later it
 * counts on from the number on screen. With reduced motion, or without
 * IntersectionObserver, the final value shows at once.
 *
 * Screen readers get the final value straight away; the moving digits are
 * hidden from them.
 */
export function CountUp({ value, className, duration, format }: CountUpProps) {
  const display = format ?? defaultFormat;
  const target = Number.isFinite(value) ? value : 0;

  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(() => countStart(target, null, true));
  const shownRef = useRef(shown);
  const revealedRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const [inView, setInView] = useState(false);

  const setBoth = (next: number) => {
    shownRef.current = next;
    setShown(next);
  };

  // Reduced motion: never animate, show the answer before the first paint.
  useIsomorphicLayoutEffect(() => {
    if (prefersReducedMotion()) {
      revealedRef.current = true;
      setBoth(target);
    }
    // Only on mount: later changes are handled by the count effect.
  }, []);

  // Wait until the number is on screen for the first count.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.2 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) {
      revealedRef.current = true;
      setBoth(target);
      return;
    }
    if (!inView) return;

    const firstReveal = !revealedRef.current;
    revealedRef.current = true;

    const from = countStart(target, shownRef.current, firstReveal);
    const seconds = countDuration(from, target, duration);
    if (seconds === 0 || from === target) {
      setBoth(target);
      return;
    }

    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = (now - startedAt) / (seconds * 1000);
      setBoth(roundForDisplay(countAt(from, target, progress), target));
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        frameRef.current = null;
      }
    };
    setBoth(from);
    frameRef.current = requestAnimationFrame(tick);

    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [inView, target, duration]);

  return (
    <span className={cn('tabular', className)}>
      <span ref={ref} aria-hidden="true">
        {display(shown)}
      </span>
      <span className="sr-only">{display(target)}</span>
    </span>
  );
}
