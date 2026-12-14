'use client';

import { useState, type MouseEvent, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { Gate } from './composer-state';

interface GatedButtonProps extends Omit<ButtonProps, 'disabled' | 'asChild'> {
  /** Whether the step this button depends on is done, and why not. */
  gate: Gate;
  /** The action is running: spinner, and no second press. */
  pending?: boolean;
  pendingLabel?: string;
  /** Tooltip while the button is ready. */
  hint?: string;
  /** Id of visible text that explains the state (touch screens have no hover). */
  describedBy?: string;
  icon?: ReactNode;
}

/**
 * A button that waits for the step before it. Until its gate opens it stays
 * faded, but still focusable (aria-disabled), so keyboard and screen reader
 * users can learn why from the tooltip and the linked text.
 */
export function GatedButton({
  gate,
  pending = false,
  pendingLabel,
  hint,
  describedBy,
  icon,
  children,
  className,
  onClick,
  ...props
}: GatedButtonProps) {
  const [tipOpen, setTipOpen] = useState(false);
  const blocked = !gate.enabled || pending;
  const tip = pending ? null : gate.enabled ? hint : gate.reason;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (blocked) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  const button = (
    <motion.span
      className="inline-flex rounded-lg"
      whileTap={blocked ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.15 }}
    >
      <Button
        {...props}
        onClick={handleClick}
        aria-disabled={blocked || undefined}
        aria-busy={pending || undefined}
        aria-describedby={describedBy}
        className={cn(
          'aria-disabled:pointer-events-none aria-disabled:translate-y-0 aria-disabled:opacity-45 aria-disabled:shadow-none aria-disabled:saturate-50',
          className,
        )}
      >
        {pending ? (
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          icon
        )}
        {pending && pendingLabel ? pendingLabel : children}
      </Button>
    </motion.span>
  );

  // The tree stays the same whether or not a tip shows, so focus survives a
  // press that turns the button into its pending state.
  return (
    <Tooltip open={Boolean(tip) && tipOpen} onOpenChange={setTipOpen}>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      {tip && <TooltipContent side="top">{tip}</TooltipContent>}
    </Tooltip>
  );
}
