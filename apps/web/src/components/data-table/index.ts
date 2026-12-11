/**
 * Data table kit (tablecn style): TanStack Table + nuqs URL state, server side paging.
 *
 * Minimal page:
 *
 *   'use client';
 *   const columns: ColumnDef<UserRow, unknown>[] = [
 *     getSelectColumn<UserRow>(),
 *     {
 *       accessorKey: 'name',
 *       header: ({ column }) => <DataTableColumnHeader column={column} />,
 *       cell: ({ row }) => <DataTableTruncate text={row.original.name} />,
 *       meta: { label: 'Name' },
 *     },
 *     {
 *       accessorKey: 'role',
 *       header: ({ column }) => <DataTableColumnHeader column={column} />,
 *       cell: ({ row }) => roleLabel(row.original.role),
 *       meta: {
 *         label: 'Role',
 *         variant: 'multiSelect',
 *         options: USER_ROLES.map((role) => ({ value: role, label: roleLabel(role) })),
 *       },
 *     },
 *   ];
 *
 *   function UsersTable() {
 *     const defaultSorting = [{ id: 'createdAt', desc: true }];
 *     const query = useDataTableQuery({ columns, defaultSorting });
 *     const list = useQuery({
 *       queryKey: ['users', query],
 *       queryFn: ({ signal }) => getUsers(toApiParams(query), signal),
 *       placeholderData: keepPreviousData,
 *     });
 *     const { table } = useDataTable({
 *       columns,
 *       defaultSorting,
 *       data: list.data?.data ?? [],
 *       pageInfo: list.data?.pageInfo,
 *     });
 *
 *     if (list.isPending) return <DataTableSkeleton columnCount={columns.length} />;
 *     return (
 *       <DataTable table={table} isFetching={list.isFetching} noun={['person', 'people']}>
 *         <DataTableToolbar table={table} searchPlaceholder="Search people…" />
 *       </DataTable>
 *     );
 *   }
 *
 * Define `columns` outside the component (or useMemo) so it stays stable.
 * The page using it must be inside a <Suspense> boundary (nuqs reads search params).
 */
export * from './types';
export { DataTable } from './data-table';
export { DataTableToolbar } from './data-table-toolbar';
export { DataTableColumnHeader } from './data-table-column-header';
export { DataTablePagination, pageWindow } from './data-table-pagination';
export { DataTableFacetedFilter } from './data-table-faceted-filter';
export { DataTableViewOptions } from './data-table-view-options';
export { DataTableSkeleton } from './data-table-skeleton';
export { DataTableTruncate } from './data-table-truncate';
export { getSelectColumn } from './data-table-select-column';
export {
  useDataTable,
  useDataTableQuery,
  toApiParams,
  parseAsSort,
  serializeSort,
  DEFAULT_PER_PAGE,
  DEFAULT_PER_PAGE_OPTIONS,
  type DataTableQuery,
  type UseDataTableProps,
  type DataTableUrlOptions,
} from './use-data-table';
