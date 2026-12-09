import { useQuery } from '@tanstack/react-query';

import { apiPost } from '../../api/client';
import type { FilterValues, QueryResult, RowsBy, RowsRequest } from '../../api/types';

/**
 * The rows behind one mark. They are read when the page opens and again when
 * it is opened again, never from an earlier visit: up to 256 KB each, and the
 * page says when it read them. So nothing is kept once the page is left.
 */
export function useRows(widgetId: number, filters: FilterValues, by: RowsBy, enabled: boolean) {
  return useQuery({
    queryKey: ['widgets', widgetId, 'rows', filters, by] as const,
    queryFn: ({ signal }) =>
      apiPost<QueryResult>(`/widgets/${String(widgetId)}/rows`, { filters, by } satisfies RowsRequest, signal),
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}
