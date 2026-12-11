'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Column, Table } from '@tanstack/react-table';
import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDebouncedValue } from '@/lib/use-cursor-pager';
import { cn } from '@/lib/utils';
import { DataTableFacetedFilter } from './data-table-faceted-filter';
import { DataTableViewOptions } from './data-table-view-options';

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  /** Placeholder for the search box. Pass null to hide the search box. */
  searchPlaceholder?: string | null;
  /** Accessible label for the search box. */
  searchLabel?: string;
  /** Debounce for search, in ms. */
  debounceMs?: number;
  /** Show the column picker. Default true. */
  showViewOptions?: boolean;
  /** Extra controls on the right, before the column picker. */
  children?: ReactNode;
  className?: string;
}

function DebouncedTextFilter<TData>({ column }: { column: Column<TData, unknown> }) {
  const meta = column.columnDef.meta;
  const external = (column.getFilterValue() as string | undefined) ?? '';
  const [value, setValue] = useState(external);
  const debounced = useDebouncedValue(value, 350);

  useEffect(() => setValue(external), [external]);
  useEffect(() => {
    if (debounced.trim() !== external) column.setFilterValue(debounced.trim() || undefined);
  }, [column, debounced, external]);

  return (
    <Input
      value={value}
      onChange={(event) => setValue(event.target.value)}
      placeholder={meta?.placeholder ?? meta?.label ?? ''}
      aria-label={meta?.label ?? meta?.placeholder ?? 'Filter'}
      className="h-9 w-full min-w-0 sm:w-40"
    />
  );
}

/**
 * Search box, one filter per column with meta.variant, a reset button and the
 * column picker. Search writes to the table's global filter (the `q` URL key).
 */
export function DataTableToolbar<TData>({
  table,
  searchPlaceholder = 'Search…',
  searchLabel = 'Search the table',
  debounceMs = 350,
  showViewOptions = true,
  children,
  className,
}: DataTableToolbarProps<TData>) {
  const globalFilter = String(table.getState().globalFilter ?? '');
  const [search, setSearch] = useState(globalFilter);
  const debouncedSearch = useDebouncedValue(search, debounceMs);
  const lastSent = useRef(globalFilter);

  // Keep the box in sync when the URL changes from elsewhere (back button, reset).
  useEffect(() => {
    if (globalFilter !== lastSent.current) {
      lastSent.current = globalFilter;
      setSearch(globalFilter);
    }
  }, [globalFilter]);

  useEffect(() => {
    const next = debouncedSearch.trim();
    if (next === lastSent.current) return;
    lastSent.current = next;
    table.setGlobalFilter(next);
  }, [debouncedSearch, table]);

  const filterColumns = table
    .getAllColumns()
    .filter((column) => column.columnDef.meta?.variant && column.getCanFilter());

  const isFiltered = table.getState().columnFilters.length > 0 || globalFilter.length > 0;

  const reset = () => {
    setSearch('');
    lastSent.current = '';
    table.setGlobalFilter('');
    table.resetColumnFilters();
  };

  return (
    <div
      role="toolbar"
      aria-orientation="horizontal"
      aria-label="Table filters"
      className={cn(
        'flex w-full flex-col gap-3 pb-4 sm:flex-row sm:items-start sm:justify-between',
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {searchPlaceholder !== null && (
          <div className="relative w-full min-w-0 sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchLabel}
              autoComplete="off"
              spellCheck={false}
              className="h-9 pl-9"
            />
          </div>
        )}
        {filterColumns.map((column) =>
          column.columnDef.meta?.variant === 'text' ? (
            <DebouncedTextFilter key={column.id} column={column} />
          ) : (
            <DataTableFacetedFilter key={column.id} column={column} />
          ),
        )}
        {isFiltered && (
          <Button variant="ghost" size="sm" className="h-9 px-2.5" onClick={reset}>
            Reset
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {children}
        {showViewOptions && <DataTableViewOptions table={table} />}
      </div>
    </div>
  );
}
