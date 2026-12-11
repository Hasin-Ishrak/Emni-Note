'use client';

import { useState, type ReactNode } from 'react';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { isAbortError, isApiError } from './api';

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error) => {
            // Cancelled fetches are expected when queries are invalidated; they
            // are not failures and should never reach the console.
            if (isAbortError(error)) return;
            // Anonymous visitors probe /auth/me and get a normal 401. Role checks
            // can also produce 403 while routing; neither is a client error.
            if (isApiError(error) && (error.status === 401 || error.status === 403)) return;
            console.error(error);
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
      }),
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
