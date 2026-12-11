'use client';

import { useId } from 'react';
import type { Table } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DEFAULT_PER_PAGE_OPTIONS } from './use-data-table';

interface DataTablePaginationProps<TData> {
  table: Table<TData>;
  perPageOptions?: readonly number[];
  /** Singular and plural nouns for the total, e.g. ['note', 'notes']. */
  noun?: [string, string];
  /** Disable the controls while a page is loading. */
  disabled?: boolean;
  className?: string;
}

/** Page numbers with gaps: 1 … 4 5 6 … 12. */
export function pageWindow(current: number, count: number, siblings = 1): (number | 'gap')[] {
  if (count <= 0) return [];
  const total = siblings * 2 + 5;
  if (count <= total) return Array.from({ length: count }, (_, index) => index + 1);

  const start = Math.max(2, current - siblings);
  const end = Math.min(count - 1, current + siblings);
  const pages: (number | 'gap')[] = [1];
  if (start > 2) pages.push('gap');
  for (let page = start; page <= end; page += 1) pages.push(page);
  if (end < count - 1) pages.push('gap');
  pages.push(count);
  return pages;
}

/**
 * Footer for a server paged table: total, rows per page, page numbers.
 * Reads everything from the table, so it works with useDataTable as is.
 */
export function DataTablePagination<TData>({
  table,
  perPageOptions = DEFAULT_PER_PAGE_OPTIONS,
  noun = ['row', 'rows'],
  disabled = false,
  className,
}: DataTablePaginationProps<TData>) {
  const perPageLabelId = useId();
  const { pageIndex, pageSize } = table.getState().pagination;
  const page = pageIndex + 1;
  const pageCount = Math.max(table.getPageCount(), 1);
  const total = table.getRowCount();
  const selected = table.getFilteredSelectedRowModel().rows.length;
  const options = perPageOptions.includes(pageSize)
    ? perPageOptions
    : [...perPageOptions, pageSize].sort((a, b) => a - b);

  const canPrev = !disabled && page > 1;
  const canNext = !disabled && page < pageCount;

  return (
    <nav
      aria-label="Table pages"
      className={cn(
        'flex flex-col gap-4 px-1 pt-4 text-sm text-muted-foreground lg:flex-row lg:items-center lg:justify-between',
        className,
      )}
    >
      <p className="min-w-0 tabular" aria-live="polite">
        {selected > 0
          ? `${formatCount(selected)} of ${formatCount(total)} selected`
          : `${formatCount(total)} ${total === 1 ? noun[0] : noun[1]}`}
        <span className="text-muted-foreground/70">
          {' '}
          · page {formatCount(page)} of {formatCount(pageCount)}
        </span>
      </p>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
        <div className="flex items-center gap-2">
          <span id={perPageLabelId} className="whitespace-nowrap">
            Rows per page
          </span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => table.setPageSize(Number(value))}
            disabled={disabled}
          >
            <SelectTrigger className="h-9 w-[4.75rem]" aria-labelledby={perPageLabelId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top">
              {options.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="hidden size-9 lg:inline-flex"
            onClick={() => table.setPageIndex(0)}
            disabled={!canPrev}
            aria-label="Go to the first page"
          >
            <ChevronsLeft aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={() => table.previousPage()}
            disabled={!canPrev}
            aria-label="Go to the previous page"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>

          <ol className="hidden items-center gap-1 sm:flex">
            {pageWindow(page, pageCount).map((item, index) =>
              item === 'gap' ? (
                <li
                  key={`gap-${index}`}
                  aria-hidden="true"
                  className="px-1 text-muted-foreground/70"
                >
                  …
                </li>
              ) : (
                <li key={item}>
                  <Button
                    variant={item === page ? 'secondary' : 'ghost'}
                    size="sm"
                    className={cn(
                      'h-9 min-w-9 px-2 tabular',
                      item === page &&
                        'border-brand/40 bg-brand-soft text-brand hover:bg-brand-soft',
                    )}
                    onClick={() => table.setPageIndex(item - 1)}
                    disabled={disabled}
                    aria-label={`Page ${item}`}
                    aria-current={item === page ? 'page' : undefined}
                  >
                    {item}
                  </Button>
                </li>
              ),
            )}
          </ol>
          <span className="px-2 tabular sm:hidden">
            {page} / {pageCount}
          </span>

          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            onClick={() => table.nextPage()}
            disabled={!canNext}
            aria-label="Go to the next page"
          >
            <ChevronRight aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden size-9 lg:inline-flex"
            onClick={() => table.setPageIndex(pageCount - 1)}
            disabled={!canNext}
            aria-label="Go to the last page"
          >
            <ChevronsRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </nav>
  );
}
