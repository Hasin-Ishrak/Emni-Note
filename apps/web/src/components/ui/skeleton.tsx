import type * as React from 'react';
import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-md bg-muted-foreground/[0.12] dark:bg-muted-foreground/[0.14]',
        className,
      )}
      aria-hidden="true"
      {...props}
    />
  );
}

export { Skeleton };
