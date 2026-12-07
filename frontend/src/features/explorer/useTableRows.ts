import { useQuery } from '@tanstack/react-query';

import { apiGetWithHeaders } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { rowsQueryString, type TableState } from './tableState';

export interface TablePage {
  result: QueryResult;
  /** From `X-Has-Next`; the only way to know there is a next page, since the total is an estimate. */
  hasNext: boolean;
}

export function tableApiPath(projectId: number, table: string): string {
  return `/projects/${String(projectId)}/tables/${encodeURIComponent(table)}`;
}

export function useTableRows(projectId: number, table: string, state: TableState) {
  const query = rowsQueryString(state);
  return useQuery({
    queryKey: ['projects', projectId, 'tables', table, 'rows', query] as const,
    queryFn: async ({ signal }): Promise<TablePage> => {
      const { body, headers } = await apiGetWithHeaders<QueryResult>(
        `${tableApiPath(projectId, table)}/rows?${query}`,
        signal,
      );
      return { result: body, hasNext: headers.get('X-Has-Next') === 'true' };
    },
  });
}
