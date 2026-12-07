import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { isUnauthenticated } from './errors';
import { endSession } from './session';

const FOUR_MINUTES_MS = 4 * 60 * 1000;

/**
 * Every refetch is a query against a project database, so nothing refetches
 * on its own. `retry` is off because React Query retries a failure three
 * times by default, which turns one timed-out query into four; each screen
 * has a retry button instead.
 */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: endSessionOn401 }),
  mutationCache: new MutationCache({ onError: endSessionOn401 }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: FOUR_MINUTES_MS,
      retry: false,
    },
  },
});

/**
 * A 401 from any query or mutation means the session ended while the user
 * worked, so the next sign-in brings them back to the same page.
 */
function endSessionOn401(error: unknown): void {
  if (isUnauthenticated(error)) {
    endSession(queryClient, window.location.pathname + window.location.search);
  }
}
