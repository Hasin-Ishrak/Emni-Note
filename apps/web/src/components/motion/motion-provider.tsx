'use client';

import type { ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';
import { durations, easings } from '@/lib/motion';

/**
 * App wide Framer Motion defaults. With `reducedMotion="user"` every motion
 * component drops transform and layout animation when the reader asks for
 * reduced motion, and keeps only opacity fades.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: durations.base, ease: easings.out }}
    >
      {children}
    </MotionConfig>
  );
}
