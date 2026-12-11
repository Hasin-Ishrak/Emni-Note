'use client';

import { useRef, type ElementType, type ReactNode, type HTMLAttributes } from 'react';
import { fadeUpStagger, useMotion } from '@/lib/motion';

interface RevealProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  /** Element to render. Defaults to div. */
  as?: ElementType;
  /**
   * Which descendants to animate. Defaults to elements marked data-reveal,
   * falling back to direct children when none are marked.
   */
  selector?: string;
  /** Re-run the entrance when this changes (for example a page of results). */
  replayKey?: unknown;
  delay?: number;
  stagger?: number;
  y?: number;
}

/**
 * Fades its children up one after another on mount. Respects reduced motion.
 *
 *   <Reveal className="grid gap-4">
 *     <Card data-reveal />
 *     <Card data-reveal />
 *   </Reveal>
 */
export function Reveal({
  children,
  as: Component = 'div',
  selector,
  replayKey,
  delay,
  stagger,
  y,
  ...props
}: RevealProps) {
  const scope = useRef<HTMLElement>(null);

  useMotion(
    ({ reduced }) => {
      const root = scope.current;
      if (!root) return;
      const marked = root.querySelectorAll(selector ?? '[data-reveal]');
      const targets = marked.length > 0 ? Array.from(marked) : Array.from(root.children);
      if (targets.length === 0) return;
      fadeUpStagger(targets, { reduced, delay, stagger, y });
    },
    { scope, dependencies: [replayKey] },
  );

  return (
    <Component ref={scope} {...props}>
      {children}
    </Component>
  );
}
