'use client';

import type { Column } from '@tanstack/react-table';
import { Check, PlusCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { formatCount } from '@/lib/format';
import { humanize } from '@/lib/labels';
import { cn } from '@/lib/utils';
import type { DataTableOption } from './types';

interface DataTableFacetedFilterProps<TData, TValue> {
  column?: Column<TData, TValue>;
  /** Button label. Defaults to the column meta label. */
  title?: string;
  /** Defaults to the column meta options. */
  options?: DataTableOption[];
  /** Allow several values. Defaults to true unless meta.variant is select. */
  multiple?: boolean;
}

/**
 * A filter button that opens a searchable list of options. Writes the
 * selection to the column filter, which useDataTable mirrors into the URL.
 */
export function DataTableFacetedFilter<TData, TValue>({
  column,
  title,
  options,
  multiple,
}: DataTableFacetedFilterProps<TData, TValue>) {
  const meta = column?.columnDef.meta;
  const label = title ?? meta?.label ?? (column ? humanize(column.id) : 'Filter');
  const choices = options ?? meta?.options ?? [];
  const allowMany = multiple ?? meta?.variant !== 'select';

  const raw = column?.getFilterValue();
  const selected = new Set<string>(
    Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' && raw ? [raw] : [],
  );

  const commit = (next: Set<string>) => {
    if (!column) return;
    const values = Array.from(next);
    if (values.length === 0) column.setFilterValue(undefined);
    else column.setFilterValue(allowMany ? values : values[0]);
  };

  const toggle = (value: string) => {
    const next = allowMany ? new Set(selected) : new Set<string>();
    if (selected.has(value)) next.delete(value);
    else next.add(value);
    commit(next);
  };

  const selectedLabels = choices.filter((option) => selected.has(option.value));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 max-w-full border-dashed border-foreground/25 px-3"
        >
          <PlusCircle aria-hidden="true" />
          <span className="truncate">{label}</span>
          {selected.size > 0 && (
            <>
              <Separator orientation="vertical" className="mx-0.5 h-4" />
              <Badge variant="success" className="rounded-md px-1.5 lg:hidden">
                {selected.size}
              </Badge>
              <span className="hidden min-w-0 gap-1 lg:flex">
                {selected.size > 2 ? (
                  <Badge variant="success" className="rounded-md px-1.5">
                    {selected.size} chosen
                  </Badge>
                ) : (
                  selectedLabels.map((option) => (
                    <Badge
                      key={option.value}
                      variant="success"
                      className="max-w-[8rem] rounded-md px-1.5"
                    >
                      <span className="truncate">{option.label}</span>
                    </Badge>
                  ))
                )}
              </span>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[14rem] p-0" align="start">
        <Command>
          <CommandInput placeholder={`Find ${label.toLowerCase()}…`} />
          <CommandList className="max-h-72">
            <CommandEmpty>Nothing matches.</CommandEmpty>
            <CommandGroup>
              {choices.map((option) => {
                const isSelected = selected.has(option.value);
                const Icon = option.icon;
                return (
                  <CommandItem
                    key={option.value}
                    value={`${option.label} ${option.value}`}
                    onSelect={() => toggle(option.value)}
                    aria-selected={isSelected}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex size-4 shrink-0 items-center justify-center border border-foreground/30',
                        allowMany ? 'rounded-[5px]' : 'rounded-full',
                        isSelected
                          ? 'border-brand bg-brand text-brand-foreground'
                          : '[&_svg]:invisible',
                      )}
                    >
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    {Icon && <Icon className="size-4 text-muted-foreground" />}
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {typeof option.count === 'number' && (
                      <span className="ml-auto text-2xs tabular text-muted-foreground">
                        {formatCount(option.count)}
                      </span>
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            {selected.size > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => commit(new Set())}
                    className="justify-center text-center"
                  >
                    Clear filter
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
