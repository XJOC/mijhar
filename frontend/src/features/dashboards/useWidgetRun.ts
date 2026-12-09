import { useQuery } from '@tanstack/react-query';

import { apiPost } from '../../api/client';
import type { FilterValues, QueryResult, RunRequest } from '../../api/types';

/**
 * One cache entry per widget and filter values: applying new values runs the
 * widget again, and going back to earlier values reuses their answer.
 */
export function widgetRunKey(widgetId: number, filters: FilterValues) {
  return ['widgets', widgetId, 'run', filters] as const;
}

/** The run request, which the card on the board and a PDF export both make, so they share one cache entry. */
export function widgetRunQuery(widgetId: number, filters: FilterValues) {
  return {
    queryKey: widgetRunKey(widgetId, filters),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiPost<QueryResult>(`/widgets/${String(widgetId)}/run`, { filters } satisfies RunRequest, signal),
  };
}

export function useWidgetRun(widgetId: number, filters: FilterValues) {
  return useQuery(widgetRunQuery(widgetId, filters));
}
