'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { easings } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';

export interface BarListItem {
  id: string;
  label: string;
  value: number;
  href?: string;
}

interface BarListProps {
  items: readonly BarListItem[];
  /** Accessible name of the list. */
  title: string;
  /** One colour for every bar: one series, one colour. */
  color?: string;
  className?: string;
}

/**
 * Ranked horizontal bars with the label above and the number at the end.
 * Thin bars from one baseline; the longest bar fills the track.
 */
export function BarList({
  items,
  title,
  color = 'hsl(var(--chart-live))',
  className,
}: BarListProps) {
  const reduced = useReducedMotion();
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <ul aria-label={title} className={cn('space-y-3', className)}>
      {items.map((item, index) => {
        const width = `${Math.max(item.value > 0 ? 2 : 0, (item.value / max) * 100)}%`;
        const row = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-xs">
              <span className="min-w-0 truncate text-muted-foreground transition-colors group-hover:text-foreground">
                {item.label}
              </span>
              <CountUp value={item.value} className="font-medium text-foreground" />
            </span>
            <span className="mt-1.5 block h-1.5 w-full rounded-full bg-muted" aria-hidden="true">
              <motion.span
                className="block h-full rounded-full transition-[width] duration-500 ease-out"
                style={{ width, backgroundColor: color, originX: 0 }}
                initial={reduced ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.7, ease: easings.out, delay: 0.05 * index }}
              />
            </span>
          </>
        );
        return (
          <li key={item.id}>
            {item.href ? (
              <Link
                href={item.href}
                className="group block rounded-md py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                {row}
              </Link>
            ) : (
              <div className="py-0.5">{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
