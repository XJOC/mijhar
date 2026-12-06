import { QueryClient } from '@tanstack/react-query';

const FOUR_MINUTES_MS = 4 * 60 * 1000;

/**
 * Every refetch is a query against a project database, so nothing refetches
 * on its own. `retry` is off because React Query retries a failure three
 * times by default, which turns one timed-out query into four; each screen
 * has a retry button instead.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: FOUR_MINUTES_MS,
      retry: false,
    },
  },
});
