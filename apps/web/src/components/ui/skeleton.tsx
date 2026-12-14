import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Placeholder block with a soft light sweeping across it. The sweep stops
 * with reduced motion. Decorative: wrap a group of skeletons in an element
 * with aria-busy and a short sr-only "Loading…" text.
 */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('skeleton rounded-md', className)} aria-hidden="true" {...props} />;
}

export { Skeleton };
