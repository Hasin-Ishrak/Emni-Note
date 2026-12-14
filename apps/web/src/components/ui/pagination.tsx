'use client';

import { useId } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const DEFAULT_SIZE_OPTIONS = [10, 20, 50] as const;

interface PaginationProps {
  page: number;
  pageSize: number;
  pageSizeOptions?: readonly number[];
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPageSize: (size: number) => void;
  disabled?: boolean;
  className?: string;
  itemLabel?: string;
}

export function Pagination({
  page,
  pageSize,
  pageSizeOptions = DEFAULT_SIZE_OPTIONS,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onPageSize,
  disabled = false,
  className,
  itemLabel = 'items',
}: PaginationProps) {
  const sizeId = useId();
  return (
    <nav
      aria-label="Pagination"
      className={cn(
        'flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <label htmlFor={sizeId} className="whitespace-nowrap">
          {itemLabel} per page
        </label>
        <select
          id={sizeId}
          value={pageSize}
          disabled={disabled}
          onChange={(event) => onPageSize(Number(event.target.value))}
          className="h-11 rounded-lg border border-input bg-card px-2 text-sm text-foreground transition-[border-color,box-shadow,background-color,color] duration-200 ease-out hover:border-foreground/30 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
        >
          {pageSizeOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={onPrev}
          disabled={disabled || !canPrev}
          aria-label="Go to previous page"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Previous
        </Button>
        <span className="px-2 text-sm tabular-nums text-muted-foreground" aria-live="polite">
          Page {page}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={onNext}
          disabled={disabled || !canNext}
          aria-label="Go to next page"
        >
          Next
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
