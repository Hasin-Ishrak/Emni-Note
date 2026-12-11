import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

interface DataTableSkeletonProps {
  columnCount: number;
  rowCount?: number;
  /** Number of filter buttons to sketch in the toolbar. 0 hides the toolbar. */
  filterCount?: number;
  /** Widths per column, any CSS length. Missing entries use "auto". */
  cellWidths?: string[];
  withViewOptions?: boolean;
  withPagination?: boolean;
  className?: string;
}

/** Placeholder shaped like a DataTable with toolbar and pagination. */
export function DataTableSkeleton({
  columnCount,
  rowCount = 8,
  filterCount = 1,
  cellWidths = [],
  withViewOptions = true,
  withPagination = true,
  className,
}: DataTableSkeletonProps) {
  return (
    <div className={cn('w-full', className)} aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading the table</span>
      {(filterCount > 0 || withViewOptions) && (
        <div className="flex w-full items-center justify-between gap-2 pb-4" aria-hidden="true">
          <div className="flex flex-1 items-center gap-2">
            <Skeleton className="h-9 w-full max-w-64 rounded-lg" />
            {Array.from({ length: filterCount }).map((_, index) => (
              <Skeleton key={index} className="hidden h-9 w-24 rounded-lg sm:block" />
            ))}
          </div>
          {withViewOptions && <Skeleton className="h-9 w-20 rounded-lg" />}
        </div>
      )}

      <Table aria-hidden="true">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {Array.from({ length: columnCount }).map((_, index) => (
              <TableHead key={index} style={{ width: cellWidths[index] ?? 'auto' }}>
                <Skeleton className="h-3 w-16" />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: rowCount }).map((_, row) => (
            <TableRow key={row} className="hover:bg-transparent">
              {Array.from({ length: columnCount }).map((_, column) => (
                <TableCell key={column} style={{ width: cellWidths[column] ?? 'auto' }}>
                  <Skeleton
                    className={cn('h-4', column === 0 ? 'w-4/5' : row % 2 ? 'w-2/3' : 'w-1/2')}
                  />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {withPagination && (
        <div className="flex items-center justify-between gap-4 px-1 pt-4" aria-hidden="true">
          <Skeleton className="h-4 w-32" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-20 rounded-lg" />
            <Skeleton className="h-9 w-36 rounded-lg" />
          </div>
        </div>
      )}
    </div>
  );
}
