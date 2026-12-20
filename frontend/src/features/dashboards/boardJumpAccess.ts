import type { QueryClient } from '@tanstack/react-query';

import { ApiError } from '../../api/client';
import { isForbidden } from '../../api/errors';
import { SEARCH_INDEX_KEY } from '../../api/search';
import { accessDenied, accessKey, currentAccessKey, handleDirectAccessError, subscribeAccess } from '../../api/session';
import type { DashboardView, Me } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { RECENT_KEY } from '../browse/useFavorite';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { dashboardQueryKey } from './useDashboard';

/** Direct requests must stop even if the session changes back before the reply arrives. */
export function watchBoardLink(client: QueryClient) {
  const user = client.getQueryData<Me>(ME_QUERY_KEY);
  if (!user?.access_revision || accessDenied()) return null;
  const access = accessKey(user);
  const controller = new AbortController();
  const check = () => {
    const state = client.getQueryState(ME_QUERY_KEY);
    if (accessDenied() || state?.status !== 'success' || state.fetchStatus !== 'idle' || currentAccessKey(client) !== access) {
      controller.abort();
    }
  };
  check();
  if (controller.signal.aborted) return null;
  const session = client.getQueryCache().find({ queryKey: ME_QUERY_KEY });
  const stopSession = client.getQueryCache().subscribe(({ query }) => {
    if (query === session) check();
  });
  const stopAccess = subscribeAccess(check);
  return {
    access,
    signal: controller.signal,
    close() {
      stopSession();
      stopAccess();
      controller.abort();
    },
  };
}

/** Opening and going back both require a fresh board definition and fresh results. */
export function forgetBoard(client: QueryClient, id: number) {
  const queryKey = dashboardQueryKey(id);
  const widgets = new Set<number>();
  for (const [, board] of client.getQueriesData<DashboardView>({ queryKey })) {
    for (const widget of board?.widgets ?? []) widgets.add(widget.id);
  }
  client.removeQueries({ queryKey });
  client.removeQueries({ queryKey: ['widgets'], predicate: ({ queryKey }) => typeof queryKey[1] === 'number' && widgets.has(queryKey[1]) });
}

export function forgetBoardNames(client: QueryClient) {
  // Invalidation would still show the previous title while refreshing the list.
  for (const queryKey of [WORKSPACE_TREE_KEY, SEARCH_INDEX_KEY, RECENT_KEY]) {
    void client.resetQueries({ queryKey });
  }
}

export function linkFailure(client: QueryClient, access: string, destinationId: number, error: unknown, peek: boolean) {
  // A forbidden peek says nothing about access to the source. On POST, the server
  // masks an inaccessible destination as missing and reserves 403 for the source.
  if (currentAccessKey(client) !== access) return 'unavailable';
  if (!(peek && isForbidden(error))) handleDirectAccessError(client, access, error);
  if (error instanceof ApiError) {
    if ([401, 403, 404, 410].includes(error.status)) {
      if (accessDenied() || currentAccessKey(client) !== access) return 'unavailable';
      forgetBoard(client, destinationId);
      forgetBoardNames(client);
      return 'unavailable';
    }
    if ([400, 409, 422].includes(error.status)) return 'invalid';
  }
  return 'failed';
}
