'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type OnChangeFn,
  type PaginationState,
  type RowSelectionState,
  type SortingState,
  type TableOptions,
  type Updater,
  type VisibilityState,
} from '@tanstack/react-table';
import {
  createParser,
  parseAsArrayOf,
  parseAsInteger,
  parseAsString,
  useQueryStates,
  type Options,
  type UseQueryStatesKeysMap,
} from 'nuqs';
import type { DataTablePageInfo } from './types';

export const DEFAULT_PER_PAGE = 20;
export const DEFAULT_PER_PAGE_OPTIONS = [10, 20, 30, 50] as const;
const ARRAY_SEPARATOR = ',';

/**
 * `sort=createdAt.desc` (several columns: `status.asc,createdAt.desc`)
 * parsed into TanStack SortingState.
 */
export const parseAsSort = createParser<SortingState>({
  parse(value) {
    const sorting: SortingState = [];
    for (const part of value.split(ARRAY_SEPARATOR)) {
      const dot = part.lastIndexOf('.');
      if (dot <= 0) continue;
      const id = part.slice(0, dot);
      const direction = part.slice(dot + 1);
      if (direction !== 'asc' && direction !== 'desc') continue;
      sorting.push({ id, desc: direction === 'desc' });
    }
    return sorting.length > 0 ? sorting : null;
  },
  serialize(sorting) {
    return sorting.map((item) => `${item.id}.${item.desc ? 'desc' : 'asc'}`).join(ARRAY_SEPARATOR);
  },
  eq(a, b) {
    return (
      a.length === b.length &&
      a.every((item, index) => item.id === b[index]?.id && item.desc === b[index]?.desc)
    );
  },
});

export function serializeSort(sorting: SortingState): string | undefined {
  if (sorting.length === 0) return undefined;
  return parseAsSort.serialize(sorting);
}

/** Current table query, ready to send to a page based list endpoint. */
export interface DataTableQuery {
  page: number;
  perPage: number;
  sorting: SortingState;
  /** `field.desc` style string, or undefined when unsorted. */
  sort: string | undefined;
  q: string;
  /** Filter values per column id. Multi selects are arrays. */
  filters: Record<string, string | string[]>;
}

/** Options shared by useDataTableQuery and useDataTable. Keep them identical for one table. */
export interface DataTableUrlOptions<TData> {
  columns: ColumnDef<TData, unknown>[];
  /** Default rows per page when the URL has none. */
  defaultPerPage?: number;
  /** Default sort when the URL has none, for example [{ id: 'createdAt', desc: true }]. */
  defaultSorting?: SortingState;
  /** Prefix for every URL key, so two tables can share one page. */
  urlKeyPrefix?: string;
  /** nuqs options: history push or replace, shallow, scroll... */
  urlOptions?: Omit<Options, 'clearOnDefault'>;
}

export interface UseDataTableProps<TData>
  extends
    DataTableUrlOptions<TData>,
    Omit<
      TableOptions<TData>,
      | 'state'
      | 'pageCount'
      | 'rowCount'
      | 'getCoreRowModel'
      | 'manualPagination'
      | 'manualSorting'
      | 'manualFiltering'
      | 'columns'
      | 'data'
    > {
  data: TData[];
  /** Server page info. Pass the last known value while a new page loads. */
  pageInfo?: Partial<DataTablePageInfo> | null;
  initialColumnVisibility?: VisibilityState;
  /** Allow sorting by more than one column at a time. Default false. */
  multiSort?: boolean;
}

function filterColumnsOf<TData>(columns: ColumnDef<TData, unknown>[]) {
  return columns
    .map((column) => ({
      id: column.id ?? ('accessorKey' in column ? String(column.accessorKey) : ''),
      variant: column.meta?.variant,
    }))
    .filter((column) => column.id && column.variant);
}

function useDataTableUrlState<TData>(options: DataTableUrlOptions<TData>) {
  const {
    columns,
    defaultPerPage = DEFAULT_PER_PAGE,
    defaultSorting = [],
    urlKeyPrefix = '',
    urlOptions,
  } = options;

  const filterColumns = useMemo(() => filterColumnsOf(columns), [columns]);

  // defaultSorting is usually an inline literal, so it is compared by value.
  const defaultSortingKey = serializeSort(defaultSorting) ?? '';
  const parsers = useMemo(() => {
    const map: UseQueryStatesKeysMap = {
      page: parseAsInteger.withDefault(1),
      perPage: parseAsInteger.withDefault(defaultPerPage),
      sort: parseAsSort.withDefault(parseAsSort.parse(defaultSortingKey) ?? []),
      q: parseAsString.withDefault(''),
    };
    for (const column of filterColumns) {
      map[column.id] =
        column.variant === 'multiSelect'
          ? parseAsArrayOf(parseAsString, ARRAY_SEPARATOR).withDefault([])
          : parseAsString.withDefault('');
    }
    return map;
  }, [filterColumns, defaultPerPage, defaultSortingKey]);

  const urlKeys = useMemo(() => {
    if (!urlKeyPrefix) return undefined;
    return Object.fromEntries(Object.keys(parsers).map((key) => [key, `${urlKeyPrefix}${key}`]));
  }, [parsers, urlKeyPrefix]);

  const [state, setState] = useQueryStates(parsers, {
    history: 'replace',
    scroll: false,
    shallow: true,
    ...urlOptions,
    clearOnDefault: true,
    urlKeys,
  });

  const page = Math.max(1, Number(state.page) || 1);
  const perPage = Math.max(1, Number(state.perPage) || defaultPerPage);
  const sortState = state.sort as SortingState | null | undefined;
  const sorting = useMemo<SortingState>(() => sortState ?? [], [sortState]);
  const q = String(state.q ?? '');

  const filters = useMemo(() => {
    const result: Record<string, string | string[]> = {};
    for (const column of filterColumns) {
      const value = state[column.id] as string | string[] | undefined;
      if (Array.isArray(value) ? value.length > 0 : Boolean(value)) {
        result[column.id] = value as string | string[];
      }
    }
    return result;
  }, [filterColumns, state]);

  const query = useMemo<DataTableQuery>(
    () => ({ page, perPage, sorting, sort: serializeSort(sorting), q, filters }),
    [page, perPage, sorting, q, filters],
  );

  return { filterColumns, setState, page, perPage, sorting, q, filters, query };
}

/**
 * Reads the table's URL state without building a table, so you can fetch
 * before the rows exist. Pass the same options you give useDataTable.
 *
 *   const query = useDataTableQuery({ columns, defaultSorting });
 *   const list = useQuery({ queryKey: ['users', query], queryFn: () => getUsers(toApiParams(query)) });
 *   const { table } = useDataTable({ columns, defaultSorting, data: list.data?.data ?? [], pageInfo: list.data?.pageInfo });
 */
export function useDataTableQuery<TData>(options: DataTableUrlOptions<TData>): DataTableQuery {
  return useDataTableUrlState(options).query;
}

/**
 * Wires a TanStack table to URL state (nuqs) for server side paging.
 *
 * URL keys: page, perPage, sort (`field.desc`), q, plus one key per column
 * whose meta.variant is set (`?status=DRAFT,QUEUED`, comma separated).
 * Changing sort, filters or search resets to page 1.
 */
export function useDataTable<TData>(props: UseDataTableProps<TData>) {
  const {
    data,
    columns,
    pageInfo,
    defaultPerPage,
    defaultSorting,
    initialColumnVisibility = {},
    multiSort = false,
    urlKeyPrefix,
    urlOptions,
    ...tableProps
  } = props;

  const { filterColumns, setState, page, perPage, sorting, q, filters, query } =
    useDataTableUrlState({ columns, defaultPerPage, defaultSorting, urlKeyPrefix, urlOptions });

  const columnFilters = useMemo<ColumnFiltersState>(
    () => Object.entries(filters).map(([id, value]) => ({ id, value })),
    [filters],
  );

  const pagination = useMemo<PaginationState>(
    () => ({ pageIndex: page - 1, pageSize: perPage }),
    [page, perPage],
  );

  const [columnVisibility, setColumnVisibility] =
    useState<VisibilityState>(initialColumnVisibility);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  const onPaginationChange: OnChangeFn<PaginationState> = useCallback(
    (updater: Updater<PaginationState>) => {
      const next = typeof updater === 'function' ? updater(pagination) : updater;
      void setState({
        page: next.pageSize !== pagination.pageSize ? 1 : next.pageIndex + 1,
        perPage: next.pageSize,
      });
    },
    [pagination, setState],
  );

  const onSortingChange: OnChangeFn<SortingState> = useCallback(
    (updater: Updater<SortingState>) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater;
      void setState({ sort: next.length > 0 ? next : null, page: 1 });
    },
    [sorting, setState],
  );

  const onColumnFiltersChange: OnChangeFn<ColumnFiltersState> = useCallback(
    (updater: Updater<ColumnFiltersState>) => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const patch: Record<string, string | string[] | number | null> = { page: 1 };
      for (const column of filterColumns) {
        const found = next.find((filter) => filter.id === column.id);
        const value = found?.value as string | string[] | undefined;
        const empty = value === undefined || (Array.isArray(value) ? value.length === 0 : !value);
        patch[column.id] = empty ? null : value;
      }
      void setState(patch);
      setRowSelection({});
    },
    [columnFilters, filterColumns, setState],
  );

  const onGlobalFilterChange: OnChangeFn<string> = useCallback(
    (updater: Updater<string>) => {
      const next = typeof updater === 'function' ? updater(q) : updater;
      const trimmed = String(next ?? '').trim();
      if (trimmed === q) return;
      void setState({ q: trimmed || null, page: 1 });
      setRowSelection({});
    },
    [q, setState],
  );

  const total = pageInfo?.total;
  const pageCount =
    pageInfo?.pageCount ?? (typeof total === 'number' ? Math.ceil(total / perPage) : -1);

  // A filter can shrink the result below the current page: step back to the last page.
  useEffect(() => {
    if (pageCount > 0 && page > pageCount) void setState({ page: pageCount });
  }, [page, pageCount, setState]);

  const table = useReactTable<TData>({
    ...tableProps,
    data,
    columns,
    pageCount,
    rowCount: total,
    state: {
      pagination,
      sorting,
      columnFilters,
      globalFilter: q,
      columnVisibility,
      rowSelection,
    },
    enableMultiSort: multiSort,
    enableRowSelection: tableProps.enableRowSelection ?? true,
    onPaginationChange,
    onSortingChange,
    onColumnFiltersChange,
    onGlobalFilterChange,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
  });

  const reset = useCallback(() => {
    const patch: Record<string, null> = { page: null, sort: null, q: null };
    for (const column of filterColumns) patch[column.id] = null;
    void setState(patch);
    setRowSelection({});
  }, [filterColumns, setState]);

  return { table, query, reset };
}

/**
 * Flattens a DataTableQuery into plain search params for an API call:
 * `{ page: 1, perPage: 20, sort: 'createdAt.desc', q: 'tea', status: 'DRAFT,QUEUED' }`.
 */
export function toApiParams(query: DataTableQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { page: query.page, perPage: query.perPage };
  if (query.sort) params.sort = query.sort;
  if (query.q) params.q = query.q;
  for (const [key, value] of Object.entries(query.filters)) {
    params[key] = Array.isArray(value) ? value.join(ARRAY_SEPARATOR) : value;
  }
  return params;
}
