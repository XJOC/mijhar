import { hashKey, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useId, useSyncExternalStore } from 'react';

import { apiPost } from '../../api/client';
import { accessDenied, accessKey, subscribeAccess } from '../../api/session';
import type { DashboardView, FilterValues, Me, QueryResult, RunRequest, Widget } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { dashboardQueryKey } from './useDashboard';

/**
 * Common prefix for ordinary runs, private revisions and dashboard refresh.
 */
export function widgetRunKey(widgetId: number, filters: FilterValues) {
  return ['widgets', widgetId, 'run', filters] as const;
}

/** Private cards require both checks, including a new read that returned identical public fields. */
export function runRevision(client: QueryClient, dashboardId: number) {
  const me = client.getQueryState<Me>(ME_QUERY_KEY);
  const board = client.getQueryState<DashboardView>(dashboardQueryKey(dashboardId));
  if (accessDenied() || !me?.data?.access_revision || board?.data?.id !== dashboardId) return null;
  if ([me, board].some(state => state.status !== 'success' || state.fetchStatus !== 'idle' || state.isInvalidated)) return null;
  return JSON.stringify([accessKey(me.data), me.dataUpdateCount, me.dataUpdatedAt, dashboardId, board.dataUpdateCount, board.dataUpdatedAt]);
}

function useRunRevision(card?: Widget) {
  const client = useQueryClient();
  const visit = useId();
  const id = card?.dashboard_id;
  const subscribe = useCallback((notify: () => void) => {
    if (id === undefined) return () => undefined;
    const session = hashKey(ME_QUERY_KEY);
    const board = hashKey(dashboardQueryKey(id));
    const release = subscribeAccess(notify);
    const stop = client.getQueryCache().subscribe(({ type, query }) => {
      if (type !== 'updated' && type !== 'removed' && type !== 'added') return;
      if (query.queryHash === session || query.queryHash === board) notify();
    });
    return () => { stop(); release(); };
  }, [client, id]);
  const read = () => id === undefined ? undefined : runRevision(client, id);
  const revision = useSyncExternalStore(subscribe, read, read);
  return revision && hashKey([visit, revision, card?.shared_metric, card?.visual_config]);
}

/** Only ordinary runs may share an answer with a previous visit or a PDF export. */
export function widgetRunQuery(widgetId: number, filters: FilterValues, revision?: string | null) {
  const key = widgetRunKey(widgetId, filters);
  return {
    // Linked filters observe the first four fields even for private cards.
    queryKey: revision === undefined ? key : [...key, revision] as const,
    ...(revision !== undefined && {
      enabled: revision !== null, gcTime: 0, staleTime: 0, retry: false, refetchOnMount: 'always' as const,
    }),
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      // A manual refresh bypasses enabled.
      if (revision === null) throw new DOMException('Unverified widget run', 'AbortError');
      const result = await apiPost<QueryResult>(`/widgets/${String(widgetId)}/run`, { filters } satisfies RunRequest, signal);
      signal.throwIfAborted();
      return result;
    },
  };
}

export function useWidgetRun(widgetId: number, filters: FilterValues, privateCard?: Widget) {
  const revision = useRunRevision(privateCard);
  return useQuery(widgetRunQuery(widgetId, filters, revision));
}
