'use client';

import Link from 'next/link';
import { PenLine } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export const READ_ONLY_TOOLTIP = 'Your account can only read for now.';

interface WriteNoteButtonProps {
  /** True while the account is banned: the button fades and explains why. */
  blocked: boolean;
  label?: string;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  className?: string;
}

/**
 * The dashboard's primary action. While the account can only read, it stays
 * in place but faded, keyboard focusable, and its tooltip says why.
 */
export function WriteNoteButton({
  blocked,
  label = 'Write a note',
  size,
  variant = 'default',
  className,
}: WriteNoteButtonProps) {
  const button = (
    <Button asChild size={size} variant={variant} aria-disabled={blocked} className={className}>
      <Link href="/dashboard/notes/new">
        <PenLine aria-hidden="true" />
        {label}
        {blocked && <span className="sr-only">. {READ_ONLY_TOOLTIP}</span>}
      </Link>
    </Button>
  );

  if (!blocked) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{READ_ONLY_TOOLTIP}</TooltipContent>
    </Tooltip>
  );
}
