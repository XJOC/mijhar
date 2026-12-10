import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { readValueList } from './valueList';

/** Whose filters these are: a dashboard's or a saved question's, which serve their lists at paths of one shape. */
export interface FilterOwner {
  kind: 'dashboards' | 'questions';
  id: number;
}

/**
 * Under the owner's own key, so saving it in the editor (which invalidates
 * `['dashboards', id]` or `['questions']`) drops its lists too.
 */
export function filterValuesKey(owner: FilterOwner, name: string) {
  return [owner.kind, owner.id, 'filters', name, 'values'] as const;
}

/** The query's options, apart from the hook so a test can drive an observer with them. */
export function filterValuesOptions(owner: FilterOwner, name: string, enabled: boolean) {
  return {
    queryKey: filterValuesKey(owner, name),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiGet<QueryResult>(`/${owner.kind}/${String(owner.id)}/filters/${encodeURIComponent(name)}/values`, signal),
    enabled,
    select: readValueList,
    // The panel is loaded on first open and reads these after the reply may
    // have landed. React Query tells a reader only about properties it has
    // read, and the chip reads just `data`, so a failure would never reach the
    // panel (it would show its skeleton for good) unless asked for here.
    notifyOnChangeProps: ['status', 'error', 'data', 'dataUpdatedAt'] satisfies (keyof UseQueryResult)[],
  };
}

/**
 * Whether the list is asked for: while the viewer has the filter open, or
 * when the link already holds a value, which the chip names by its label. A
 * filter with neither asks for nothing. Both use one query key, so opening a
 * filter whose list is already loading or loaded sends no second request.
 */
export function wantsValues(open: boolean, applied: readonly string[]): boolean {
  return open || applied.length > 0;
}

/**
 * The values of a list filter, from `wantsValues`; once loaded, they stay in
 * the cache for the project's staleTime like any other query.
 */
export function useFilterValues(owner: FilterOwner, name: string, enabled: boolean) {
  return useQuery(filterValuesOptions(owner, name, enabled));
}

export type FilterValuesQuery = ReturnType<typeof useFilterValues>;
