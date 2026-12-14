'use client';

import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { drawPath } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface ProgressRingProps {
  value: number;
  max: number;
  /** Diameter in px. */
  size?: number;
  /** Ring thickness in px. */
  thickness?: number;
  /** Accessible description, for example "2 of 3 approvals". */
  label: string;
  /** Shown in the middle of the ring. */
  children?: ReactNode;
  /** Any CSS colour for the filled arc. */
  color?: string;
  className?: string;
}

/** A ring that fills to value / max, drawing itself in on mount. */
export function ProgressRing({
  value,
  max,
  size = 88,
  thickness = 8,
  label,
  children,
  color = 'hsl(var(--brand))',
  className,
}: ProgressRingProps) {
  const reduced = useReducedMotion();
  const safeMax = max > 0 ? max : 1;
  const progress = Math.min(Math.max(value / safeMax, 0), 1);
  const radius = (size - thickness) / 2;
  const centre = size / 2;

  return (
    <div
      role="img"
      aria-label={label}
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={centre}
          cy={centre}
          r={radius}
          fill="none"
          stroke="hsl(var(--brand-soft))"
          strokeWidth={thickness}
        />
        <motion.circle
          cx={centre}
          cy={centre}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          transform={`rotate(-90 ${centre} ${centre})`}
          variants={drawPath}
          custom={progress}
          initial={reduced ? false : 'hidden'}
          animate="show"
          style={{ opacity: progress === 0 ? 0 : 1 }}
        />
      </svg>
      {children && (
        <span className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {children}
        </span>
      )}
    </div>
  );
}
