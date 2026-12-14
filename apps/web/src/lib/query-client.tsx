'use client';

import { useState, type ReactNode } from 'react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { isAbortError, isApiError } from './api';
import { queryKeys } from './query-keys';

/** True for the 403 every write answers with while the account is banned. */
export function isBannedError(error: unknown): boolean {
  return isApiError(error) && error.code === 'USER_BANNED';
}

function createQueryClient(): QueryClient {
  // A write refused with USER_BANNED means the ban landed while this tab was
  // open. Refetch /auth/me once so every gate flips to read only at the same time.
  const onBanned = (error: unknown) => {
    if (!isBannedError(error)) return;
    void client
      .invalidateQueries({ queryKey: queryKeys.authMe }, { cancelRefetch: false })
      .catch(() => undefined);
    void client
      .invalidateQueries({ queryKey: ['notes'] }, { cancelRefetch: false })
      .catch(() => undefined);
  };

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        // Cancelled fetches are expected when queries are invalidated; they
        // are not failures and should never reach the console.
        if (isAbortError(error)) return;
        onBanned(error);
        // Anonymous visitors probe /auth/me and get a normal 401. Role checks
        // can also produce 403 while routing; neither is a client error.
        if (isApiError(error) && (error.status === 401 || error.status === 403)) return;
        console.error(error);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        if (isAbortError(error)) return;
        onBanned(error);
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) => !isAbortError(error) && failureCount < 1,
        refetchOnWindowFocus: false,
        throwOnError: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });
  return client;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
