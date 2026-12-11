import type { ComponentType } from 'react';
import type { RowData } from '@tanstack/react-table';

/** One choice in a faceted filter. `value` is what goes in the URL and API. */
export interface DataTableOption {
  label: string;
  value: string;
  /** Optional count shown at the right of the option. */
  count?: number;
  icon?: ComponentType<{ className?: string }>;
}

/**
 * How a column can be filtered from the toolbar.
 * select: pick one value. multiSelect: pick several (comma separated in the URL).
 * text: free text written to its own URL key.
 */
export type DataTableFilterVariant = 'text' | 'select' | 'multiSelect';

/** Server side page info, as the API returns it in `pageInfo`. */
export interface DataTablePageInfo {
  page: number;
  perPage: number;
  total: number;
  pageCount: number;
}

declare module '@tanstack/react-table' {
  // Names must match the upstream declaration for interface merging.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Human label used in the header, the view menu and filter buttons. */
    label?: string;
    /** Placeholder for text filters. */
    placeholder?: string;
    /** Turns the column into a toolbar filter. */
    variant?: DataTableFilterVariant;
    /** Choices for select and multiSelect filters. */
    options?: DataTableOption[];
    icon?: ComponentType<{ className?: string }>;
    /** Extra classes for this column's header and cells (widths, alignment). */
    className?: string;
  }
}
