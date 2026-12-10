'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

interface CursorPagerOptions {
  defaultLimit?: number;
  limitOptions?: readonly number[];
}

export interface CursorPager {
  cursor: string | undefined;
  page: number;
  limit: number;
  canPrev: boolean;
  next: (nextCursor: string | null) => void;
  prev: () => void;
  setLimit: (limit: number) => void;
  reset: () => void;
  updateQuery: (patch: Record<string, string | null>) => void;
}

/**
 * Cursor pagination cannot jump to a page number, so we keep a client-side
 * stack of cursors. Cursor, page and limit are mirrored into the query string
 * so a refresh or shared link lands on the same slice where possible.
 */
export function useCursorPager(options: CursorPagerOptions = {}): CursorPager {
  const { defaultLimit = 20 } = options;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialCursor = searchParams.get('cursor') ?? '';
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const parsedLimit = Number.parseInt(searchParams.get('limit') ?? String(defaultLimit), 10);

  const [stack, setStack] = useState<string[]>([initialCursor]);
  const [page, setPage] = useState(Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1);
  const [limit, setLimitState] = useState(
    Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : defaultLimit,
  );

  const replaceUrl = useCallback(
    (params: URLSearchParams) => {
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const writeState = useCallback(
    (nextCursor: string, nextPage: number, nextLimit: number) => {
      const params = new URLSearchParams(window.location.search);
      if (nextCursor) params.set('cursor', nextCursor);
      else params.delete('cursor');
      if (nextPage > 1) params.set('page', String(nextPage));
      else params.delete('page');
      if (nextLimit !== defaultLimit) params.set('limit', String(nextLimit));
      else params.delete('limit');
      replaceUrl(params);
    },
    [defaultLimit, replaceUrl],
  );

  const next = useCallback(
    (nextCursor: string | null) => {
      if (!nextCursor) return;
      setStack((current) => {
        const updated = [...current, nextCursor];
        setPage(updated.length);
        writeState(nextCursor, updated.length, limit);
        return updated;
      });
    },
    [limit, writeState],
  );

  const prev = useCallback(() => {
    setStack((current) => {
      if (current.length > 1) {
        const updated = current.slice(0, -1);
        const nextPage = updated.length;
        setPage(nextPage);
        writeState(updated[updated.length - 1] ?? '', nextPage, limit);
        return updated;
      }
      if (page > 1) {
        setPage(1);
        writeState('', 1, limit);
      }
      return current;
    });
  }, [limit, page, writeState]);

  const setLimit = useCallback(
    (nextLimit: number) => {
      setLimitState(nextLimit);
      setStack(['']);
      setPage(1);
      writeState('', 1, nextLimit);
    },
    [writeState],
  );

  const reset = useCallback(() => {
    setStack(['']);
    setPage(1);
    writeState('', 1, limit);
  }, [limit, writeState]);

  const updateQuery = useCallback(
    (patch: Record<string, string | null>) => {
      const params = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') params.delete(key);
        else params.set(key, value);
      }
      params.delete('cursor');
      params.delete('page');
      setStack(['']);
      setPage(1);
      replaceUrl(params);
    },
    [replaceUrl],
  );

  return {
    cursor: stack[stack.length - 1] || undefined,
    page,
    limit,
    canPrev: page > 1,
    next,
    prev,
    setLimit,
    reset,
    updateQuery,
  };
}

export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
