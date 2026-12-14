'use client';

import { useRef, type ReactNode } from 'react';
import { fadeUpStagger, useMotion } from '@/lib/motion';
import { CountUp } from '@/components/motion/count-up';
import { cn } from '@/lib/utils';

/**
 * Fades table rows in, one after another, when a new set of rows arrives
 * (first load, another page, a new sort or filter). A background refetch with
 * the same rows does not replay it. Reduced motion shows the rows at once.
 *
 *   <RowReveal rowsKey={rows.map((row) => row.id).join()}>
 *     <DataTable ... />
 *   </RowReveal>
 */
export function RowReveal({
  rowsKey,
  children,
  className,
}: {
  rowsKey: string;
  children: ReactNode;
  className?: string;
}) {
  const scope = useRef<HTMLDivElement>(null);
  useMotion(
    ({ reduced }) => {
      const rows = scope.current?.querySelectorAll('tbody > tr');
      if (!rows || rows.length === 0) return;
      fadeUpStagger(Array.from(rows), { reduced, y: 6, duration: 0.32, stagger: 0.025 });
    },
    { scope, dependencies: [rowsKey] },
  );
  return (
    <div ref={scope} className={cn('min-w-0', className)}>
      {children}
    </div>
  );
}

/** "24 people", counting up. Sits in a table toolbar. Renders nothing until the total is known. */
export function TableTotal({
  total,
  noun,
  className,
}: {
  total: number | undefined;
  noun: [string, string];
  className?: string;
}) {
  if (total === undefined) return null;
  return (
    <span className={cn('whitespace-nowrap text-xs text-muted-foreground', className)}>
      <CountUp value={total} className="font-medium text-foreground" />{' '}
      {total === 1 ? noun[0] : noun[1]}
    </span>
  );
}
