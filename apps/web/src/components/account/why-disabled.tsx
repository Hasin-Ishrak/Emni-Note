'use client';

import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface WhyDisabledProps {
  /**
   * Why the control cannot be used yet. When empty the child renders as it is,
   * with no wrapper, so the same markup works in both states.
   */
  reason?: string | null;
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  className?: string;
}

/**
 * Gives a disabled control a voice. A disabled button takes no focus and no
 * pointer events, so the reason would be lost; this wrapper takes them instead.
 * Hover or keyboard focus shows the reason in a tooltip, and screen readers
 * hear it right after the control's own name.
 *
 *   <WhyDisabled reason={empty ? 'Nothing is waiting yet.' : null}>
 *     <Button disabled={empty}>Send all</Button>
 *   </WhyDisabled>
 */
export function WhyDisabled({
  reason,
  children,
  side = 'top',
  align = 'center',
  className,
}: WhyDisabledProps) {
  if (!reason) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            'inline-flex max-w-full cursor-not-allowed rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            '[&_:disabled]:pointer-events-none [&_[aria-disabled=true]]:pointer-events-none',
            className,
          )}
        >
          {children}
          <span className="sr-only">{` ${reason}`}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side={side} align={align}>
        {reason}
      </TooltipContent>
    </Tooltip>
  );
}
