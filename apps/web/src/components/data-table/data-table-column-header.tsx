'use client';

import type { Column } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown, EyeOff, X } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { humanize } from '@/lib/labels';
import { cn } from '@/lib/utils';

interface DataTableColumnHeaderProps<TData, TValue> {
  column: Column<TData, TValue>;
  /** Header text. Defaults to column.columnDef.meta.label. */
  title?: string;
  className?: string;
}

/**
 * Sortable column header with a small menu: sort up, sort down, clear, hide.
 *
 *   header: ({ column }) => <DataTableColumnHeader column={column} title="Created" />
 */
export function DataTableColumnHeader<TData, TValue>({
  column,
  title,
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  const label = title ?? column.columnDef.meta?.label ?? humanize(column.id);
  const canSort = column.getCanSort();
  const canHide = column.getCanHide();

  if (!canSort && !canHide) {
    return <span className={cn('block truncate', className)}>{label}</span>;
  }

  const sorted = column.getIsSorted();
  const sortLabel =
    sorted === 'asc' ? 'sorted up' : sorted === 'desc' ? 'sorted down' : 'not sorted';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          '-ml-2 inline-flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-lg px-2 text-2xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted data-[state=open]:text-foreground',
          sorted && 'text-foreground',
          className,
        )}
        aria-label={`${label}, ${sortLabel}. Open column options`}
      >
        <span className="truncate">{label}</span>
        {canSort &&
          (sorted === 'desc' ? (
            <ArrowDown className="size-3.5 shrink-0" aria-hidden="true" />
          ) : sorted === 'asc' ? (
            <ArrowUp className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
          ))}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        {canSort && (
          <>
            <DropdownMenuItem onSelect={() => column.toggleSorting(false)}>
              <ArrowUp className="size-4 text-muted-foreground" aria-hidden="true" />
              Sort up
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => column.toggleSorting(true)}>
              <ArrowDown className="size-4 text-muted-foreground" aria-hidden="true" />
              Sort down
            </DropdownMenuItem>
            {sorted && (
              <DropdownMenuItem onSelect={() => column.clearSorting()}>
                <X className="size-4 text-muted-foreground" aria-hidden="true" />
                Clear sorting
              </DropdownMenuItem>
            )}
          </>
        )}
        {canSort && canHide && <DropdownMenuSeparator />}
        {canHide && (
          <DropdownMenuItem onSelect={() => column.toggleVisibility(false)}>
            <EyeOff className="size-4 text-muted-foreground" aria-hidden="true" />
            Hide column
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
