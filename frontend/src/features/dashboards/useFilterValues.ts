import { useQuery } from '@tanstack/react-query';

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

/**
 * The values of a list filter. `enabled` is true only while the viewer has
 * the filter open, so a list nobody opened is never asked for; once loaded,
 * it stays in the cache for the project's staleTime like any other query.
 */
export function useFilterValues(dashboardId: number, name: string, enabled: boolean) {
  return useQuery({
    queryKey: filterValuesKey(dashboardId, name),
    queryFn: ({ signal }) =>
      apiGet<QueryResult>(`/dashboards/${String(dashboardId)}/filters/${encodeURIComponent(name)}/values`, signal),
    enabled,
    select: readValueList,
  });
}

export type FilterValuesQuery = ReturnType<typeof useFilterValues>;
