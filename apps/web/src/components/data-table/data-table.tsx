'use client';

import type { ReactNode } from 'react';
import { flexRender, type Table as TanstackTable } from '@tanstack/react-table';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { DataTablePagination } from './data-table-pagination';

interface DataTableProps<TData> {
  table: TanstackTable<TData>;
  /** Toolbar or anything else above the table. */
  children?: ReactNode;
  /** Shown in place of rows when there are none. */
  empty?: ReactNode;
  /** Shown in a bar under the table while rows are selected. */
  actionBar?: ReactNode;
  /** A new page is loading: dims the rows and disables paging. */
  isFetching?: boolean;
  /** Hide the pagination footer. */
  hidePagination?: boolean;
  perPageOptions?: readonly number[];
  /** Singular and plural nouns for the total, e.g. ['note', 'notes']. */
  noun?: [string, string];
  /** Called when a row is clicked (not when a button or link inside it is). */
  onRowClick?: (row: TData) => void;
  className?: string;
}

/**
 * Server paged table. Pair it with useDataTable:
 *
 *   const { table } = useDataTable({ data: list.data?.data ?? [], columns, pageInfo: list.data?.pageInfo });
 *   return (
 *     <DataTable table={table} isFetching={list.isFetching} noun={['user', 'users']}>
 *       <DataTableToolbar table={table} searchPlaceholder="Search people…" />
 *     </DataTable>
 *   );
 *
 * Column widths and alignment come from columnDef.size or meta.className.
 * Wrap long text cells in <DataTableTruncate /> so they never escape the column.
 */
export function DataTable<TData>({
  table,
  children,
  empty,
  actionBar,
  isFetching = false,
  hidePagination = false,
  perPageOptions,
  noun,
  onRowClick,
  className,
}: DataTableProps<TData>) {
  const rows = table.getRowModel().rows;
  const columnCount = table.getVisibleLeafColumns().length;
  const hasSelection = table.getFilteredSelectedRowModel().rows.length > 0;

  return (
    <div className={cn('flex w-full min-w-0 flex-col', className)}>
      {children}
      <div
        aria-busy={isFetching}
        className={cn('transition-opacity duration-200', isFetching && 'opacity-70')}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const explicitSize = header.column.columnDef.size;
                  return (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      style={explicitSize ? { width: header.getSize() } : undefined}
                      className={cn('whitespace-nowrap', header.column.columnDef.meta?.className)}
                      aria-sort={
                        header.column.getIsSorted() === 'asc'
                          ? 'ascending'
                          : header.column.getIsSorted() === 'desc'
                            ? 'descending'
                            : undefined
                      }
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length > 0 ? (
              rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? 'selected' : undefined}
                  onClick={
                    onRowClick
                      ? (event) => {
                          const target = event.target as HTMLElement;
                          if (
                            target.closest('a, button, input, [role="checkbox"], [role="menuitem"]')
                          )
                            return;
                          onRowClick(row.original);
                        }
                      : undefined
                  }
                  className={cn(onRowClick && 'cursor-pointer')}
                >
                  {row.getVisibleCells().map((cell) => {
                    const explicitSize = cell.column.columnDef.size;
                    return (
                      <TableCell
                        key={cell.id}
                        style={explicitSize ? { width: cell.column.getSize() } : undefined}
                        className={cn('min-w-0', cell.column.columnDef.meta?.className)}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columnCount} className="h-36 text-center">
                  {empty ?? (
                    <div className="mx-auto max-w-sm space-y-1">
                      <p className="font-serif text-lg font-medium">Nothing here yet.</p>
                      <p className="text-sm text-muted-foreground">
                        Try a different search, or clear the filters.
                      </p>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {hasSelection && actionBar && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 shadow-paper">
          {actionBar}
        </div>
      )}

      {!hidePagination && (
        <DataTablePagination
          table={table}
          perPageOptions={perPageOptions}
          noun={noun}
          disabled={isFetching}
        />
      )}
    </div>
  );
}
