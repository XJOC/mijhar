import { queryOptions, useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import { SEARCH_INDEX_KEY, type SearchIndex } from '../../api/search';
import { prepareIndex } from './indexModel';

export const searchOptions = queryOptions({
  queryKey: SEARCH_INDEX_KEY,
  queryFn: async ({ client }) => {
    // Reading the observer signal would also abort when the search bar closes.
    // Access changes remove the query, while explicit cancellation reverts it to idle.
    const cache = client.getQueryCache();
    const query = cache.find({ queryKey: SEARCH_INDEX_KEY });
    const controller = new AbortController();
    const unsubscribe = cache.subscribe((event) => {
      if (event.query !== query) return;
      if (event.type === 'removed' || (event.type === 'updated' && query.state.fetchStatus === 'idle')) {
        controller.abort();
      }
    });
    try {
      return await apiGet<SearchIndex>('/search/index', controller.signal);
    } finally {
      unsubscribe();
    }
  },
  select: prepareIndex,
  staleTime: Infinity,
  gcTime: Infinity,
});

/** Asked for on first open and kept until the session or indexed names change. */
export function useSearchIndex() {
  return useQuery(searchOptions);
}
