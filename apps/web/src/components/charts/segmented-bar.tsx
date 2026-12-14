'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { easings } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { CountUp } from '@/components/motion/count-up';
import { sharePercents, total as sum } from './scale';

export interface SegmentPart {
  id: string;
  label: string;
  value: number;
  /** Any CSS colour for the block. */
  color: string;
  /** Optional link, for example the posts list filtered to this state. */
  href?: string;
}

interface SegmentedBarProps {
  parts: readonly SegmentPart[];
  /** Accessible name, for example "Your notes by state". */
  title: string;
  /** Singular and plural noun, for tooltips. */
  noun?: readonly [string, string];
  /** Shown in place of the bar when every part is zero. */
  emptyText?: string;
  className?: string;
}

const numberFormat = new Intl.NumberFormat('en-GB');
/** Shares under this many percent are too narrow for a printed label. */
const LABEL_MIN_SHARE = 12;

/**
 * One whole split into parts: a tall bar of blocks with 2px gaps, shares
 * printed inside the blocks that are wide enough, and a legend underneath.
 * Every block has a tooltip and, when it has a link, opens that list.
 */
export function SegmentedBar({
  parts,
  title,
  noun = ['note', 'notes'],
  emptyText = 'Nothing to show yet.',
  className,
}: SegmentedBarProps) {
  const reduced = useReducedMotion();
  const values = parts.map((part) => part.value);
  const shares = sharePercents(values);
  const totalValue = sum(values);
  const nounFor = (value: number) => (value === 1 ? noun[0] : noun[1]);

  return (
    <figure className={cn('min-w-0', className)}>
      <figcaption className="sr-only">
        {title}: {parts.map((part) => `${part.label} ${numberFormat.format(part.value)}`).join(', ')}
      </figcaption>

      {totalValue === 0 ? (
        <div className="flex h-7 items-center rounded-md bg-muted px-3 text-2xs text-muted-foreground">
          {emptyText}
        </div>
      ) : (
        <div className="flex h-7 w-full gap-[2px] rounded-md">
          {parts.map((part, index) => {
            if (part.value <= 0) return null;
            const share = shares[index] ?? 0;
            const label = `${part.label}: ${numberFormat.format(part.value)} ${nounFor(part.value)}, ${share}%`;
            const block = (
              <motion.span
                className="flex h-full w-full min-w-[6px] items-center overflow-hidden rounded-[4px] px-2 text-[0.6875rem] font-semibold text-white dark:text-neutral-950"
                style={{ backgroundColor: part.color, originX: 0 }}
                initial={reduced ? false : { opacity: 0, scaleX: 0.6 }}
                animate={{ opacity: 1, scaleX: 1 }}
                transition={{ duration: 0.45, ease: easings.out, delay: 0.05 * index }}
              >
                {share >= LABEL_MIN_SHARE && <span aria-hidden="true">{share}%</span>}
              </motion.span>
            );
            return (
              <Tooltip key={part.id}>
                <TooltipTrigger asChild>
                  {part.href ? (
                    <Link
                      href={part.href}
                      aria-label={`${label}. See these ${noun[1]}.`}
                      className="flex h-full rounded-[4px] outline-none transition-[filter] duration-150 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                      style={{ flexGrow: part.value, flexBasis: 0 }}
                    >
                      {block}
                    </Link>
                  ) : (
                    <span
                      tabIndex={0}
                      role="img"
                      aria-label={label}
                      className="flex h-full rounded-[4px] outline-none transition-[filter] duration-150 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                      style={{ flexGrow: part.value, flexBasis: 0 }}
                    >
                      {block}
                    </span>
                  )}
                </TooltipTrigger>
                <TooltipContent>
                  <span className="tabular font-semibold">{numberFormat.format(part.value)}</span>{' '}
                  {part.label.toLowerCase()}, {share}%
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      )}

      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
        {parts.map((part) => (
          <li key={part.id} className="flex min-w-0 items-center gap-2 text-xs">
            <span
              aria-hidden="true"
              className={cn('size-2.5 shrink-0 rounded-[3px]', part.value === 0 && 'opacity-35')}
              style={{ backgroundColor: part.color }}
            />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{part.label}</span>
            <CountUp value={part.value} className="font-medium text-foreground" />
          </li>
        ))}
      </ul>
    </figure>
  );
}
