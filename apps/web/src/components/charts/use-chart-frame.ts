'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { nearestIndex } from './scale';

/** Width of an element, kept fresh with a ResizeObserver. 0 until measured. */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

/**
 * The highlighted data position of a chart, driven by pointer and keyboard.
 * Arrow keys step through the points, Home and End jump, Escape clears.
 */
export function useChartCursor(xs: readonly number[]) {
  const [active, setActive] = useState<number | null>(null);
  const count = xs.length;

  const onPointerMove = useCallback(
    (event: PointerEvent<SVGElement>) => {
      const svg = event.currentTarget.ownerSVGElement ?? (event.currentTarget as SVGSVGElement);
      const box = svg.getBoundingClientRect();
      const index = nearestIndex(xs, event.clientX - box.left);
      if (index >= 0) setActive(index);
    },
    [xs],
  );

  const onPointerLeave = useCallback(() => setActive(null), []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (count === 0) return;
      const last = count - 1;
      let next: number | null | undefined;
      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowUp':
          next = active === null ? last : Math.min(last, active + 1);
          break;
        case 'ArrowLeft':
        case 'ArrowDown':
          next = active === null ? last : Math.max(0, active - 1);
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = last;
          break;
        case 'Escape':
          next = null;
          break;
        default:
          return;
      }
      event.preventDefault();
      setActive(next);
    },
    [active, count],
  );

  const onFocus = useCallback(() => {
    if (count > 0) setActive((current) => current ?? count - 1);
  }, [count]);

  const onBlur = useCallback(() => setActive(null), []);

  return { active, setActive, onPointerMove, onPointerLeave, onKeyDown, onFocus, onBlur };
}
