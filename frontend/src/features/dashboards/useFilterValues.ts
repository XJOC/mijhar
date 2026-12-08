import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { readValueList } from './valueList';

/**
 * Under the dashboard's own key, so saving the dashboard in the editor
 * (which invalidates `['dashboards', id]`) drops its lists too.
 */
export function filterValuesKey(dashboardId: number, name: string) {
  return ['dashboards', dashboardId, 'filters', name, 'values'] as const;
}

/** The query's options, apart from the hook so a test can drive an observer with them. */
export function filterValuesOptions(dashboardId: number, name: string, enabled: boolean) {
  return {
    queryKey: filterValuesKey(dashboardId, name),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiGet<QueryResult>(`/dashboards/${String(dashboardId)}/filters/${encodeURIComponent(name)}/values`, signal),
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
 * The values of a list filter. `enabled` is true only while the viewer has
 * the filter open, so a list nobody opened is never asked for; once loaded,
 * it stays in the cache for the project's staleTime like any other query.
 */
export function useFilterValues(dashboardId: number, name: string, enabled: boolean) {
  return useQuery(filterValuesOptions(dashboardId, name, enabled));
}

export type FilterValuesQuery = ReturnType<typeof useFilterValues>;
