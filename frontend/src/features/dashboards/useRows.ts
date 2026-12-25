import { useQuery } from '@tanstack/react-query';

import { apiPost } from '../../api/client';
import type { FilterValues, QueryResult, RowsRequest } from '../../api/types';

/**
 * The rows behind one mark. They are read when the page opens and again when
 * it is opened again, never from an earlier visit: up to 256 KB each, and the
 * page says when it read them. So nothing is kept once the page is left.
 */
export function useRows(widgetId: number, filters: FilterValues, mark: Pick<RowsRequest, 'by' | 'split'>, enabled: boolean) {
  return useQuery({
    queryKey: ['widgets', widgetId, 'rows', filters, mark.by, ...(mark.split === undefined ? [] : [mark.split])] as const,
    queryFn: ({ signal }) =>
      apiPost<QueryResult>(`/widgets/${String(widgetId)}/rows`, { filters, ...mark } satisfies RowsRequest, signal),
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}
