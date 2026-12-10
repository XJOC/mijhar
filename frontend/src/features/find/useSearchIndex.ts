import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import { SEARCH_INDEX_KEY, type SearchIndex } from '../../api/search';
import { prepareIndex } from './indexModel';

/**
 * Asked for when the search first opens and kept for the session; a change to
 * what it names marks it old (api/search.ts). Typing asks for nothing.
 */
export function useSearchIndex() {
  return useQuery({
    queryKey: SEARCH_INDEX_KEY,
    // No signal: closing the search must not drop a request that waits for a slow database.
    queryFn: () => apiGet<SearchIndex>('/search/index'),
    select: prepareIndex,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
