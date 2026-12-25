import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { isForbidden, isUnauthenticated } from './errors';
import { denyAccess, endSession, trackAccess } from './session';

const FOUR_MINUTES_MS = 4 * 60 * 1000;

/**
 * Every refetch is a query against a project database, so nothing refetches
 * on its own. `retry` is off because React Query retries a failure three
 * times by default, which turns one timed-out query into four; each screen
 * has a retry button instead. A request is sent also while the browser says it
 * is offline: React Query would otherwise hold it until the connection is back,
 * and the screen would wait without a word where it can say what failed.
 */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleAccessError }),
  mutationCache: new MutationCache({ onError: handleAccessError }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: FOUR_MINUTES_MS,
      retry: false,
      networkMode: 'always',
    },
    mutations: { networkMode: 'always' },
  },
});

trackAccess(queryClient);

function handleAccessError(error: unknown): void {
  if (isUnauthenticated(error)) {
    endSession(queryClient, window.location.pathname + window.location.search);
  } else if (isForbidden(error)) {
    denyAccess(queryClient);
  }
}
