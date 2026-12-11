'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface DataTableTruncateProps {
  /** The full text. Shown in a tooltip when it does not fit. */
  text: string | null | undefined;
  /** What to render in the cell. Defaults to `text`. */
  children?: ReactNode;
  /** Max width of the cell text, any CSS length. Default 18rem. */
  maxWidth?: string;
  /** Clamp to this many lines instead of a single truncated line. */
  lines?: 1 | 2 | 3;
  className?: string;
  /** Shown when text is empty. */
  fallback?: string;
}

function isCut(element: HTMLElement | null): boolean {
  if (!element) return false;
  return (
    element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1
  );
}

/**
 * Cell text that never escapes its column. Long values are cut with an
 * ellipsis and the full value appears in a tooltip, only when it is cut.
 *
 *   cell: ({ row }) => <DataTableTruncate text={row.original.email} maxWidth="14rem" />
 */
export function DataTableTruncate({
  text,
  children,
  maxWidth = '18rem',
  lines = 1,
  className,
  fallback = 'Not set',
}: DataTableTruncateProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const value = text?.trim() ? text : null;

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => setOpen(next && Boolean(value) && isCut(ref.current))}
    >
      <TooltipTrigger asChild>
        <span
          ref={ref}
          style={{ maxWidth }}
          className={cn(
            'block min-w-0 rounded-sm',
            lines === 1 ? 'truncate' : 'whitespace-normal break-words [overflow-wrap:anywhere]',
            lines === 2 && 'line-clamp-2',
            lines === 3 && 'line-clamp-3',
            !value && 'text-muted-foreground',
            className,
          )}
        >
          {children ?? value ?? fallback}
        </span>
      </TooltipTrigger>
      {value && (
        <TooltipContent side="top" align="start">
          {value}
        </TooltipContent>
      )}
    </Tooltip>
  );
}
