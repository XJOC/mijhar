import { mutationOptions, type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiGet, apiSend } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { RecentView } from '../../api/navigation';
import { accessDenied, currentAccessKey } from '../../api/session';
import type { WorkspaceTree } from '../../api/types';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { findDashboard } from '../workspace/treeModel';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { withFavorite } from './browseModel';

export const RECENT_KEY = ['me', 'recent'] as const;

/** What the person opened lately, from every device. Asked again on each visit to the home page. */
export function useRecent() {
  return useQuery({
    queryKey: RECENT_KEY,
    queryFn: ({ signal }) => apiGet<RecentView[]>('/me/recent', signal),
    staleTime: 0,
  });
}

interface Toggle {
  id: number;
  favorite: boolean;
}

/** The server's limit is 50 stars; any other failure says what it says. */
function failureText(error: unknown, favorite: boolean): string {
  return favorite && error instanceof ApiError && error.code === 'invalid_input' ? t('favorite.limit') : errorMessage(error);
}

export function favoriteOptions(client: QueryClient) {
  const key = currentAccessKey(client);
  const session = client.getQueryCache().find({ queryKey: ME_QUERY_KEY });
  const current = () => key !== undefined && !accessDenied() && currentAccessKey(client) === key
    && client.getQueryCache().find({ queryKey: ME_QUERY_KEY }) === session;

  return mutationOptions({
    mutationFn: async ({ id, favorite }: Toggle) => {
      if (!current()) throw new DOMException('Session changed', 'AbortError');
      try {
        return await apiSend<never>(favorite ? 'PUT' : 'DELETE', `/me/favorites/${String(id)}`);
      } catch (error) {
        // The global mutation handler must not apply an old 401 or 403 to a new login.
        if (!current()) throw new DOMException('Session changed', 'AbortError');
        throw error;
      }
    },
    onMutate: async ({ id, favorite }) => {
      if (!current()) return;
      await client.cancelQueries({ queryKey: WORKSPACE_TREE_KEY });
      if (!current()) return;
      const tree = client.getQueryData<WorkspaceTree>(WORKSPACE_TREE_KEY);
      if (!tree) return;
      const previous = findDashboard(tree.projects, id)?.dashboard.favorite;
      if (previous === undefined || previous === favorite) return;
      client.setQueryData(WORKSPACE_TREE_KEY, withFavorite(tree, id, favorite));
      // Even an identical refresh replaces the state. Don't retain a discarded tree.
      const state = client.getQueryState(WORKSPACE_TREE_KEY);
      if (state) return { expected: new WeakRef(state), previous };
    },
    onError: (error, { id, favorite }, context) => {
      if (!current()) return;
      const expected = context?.expected.deref();
      if (context && expected && client.getQueryState(WORKSPACE_TREE_KEY) === expected) {
        client.setQueryData<WorkspaceTree>(WORKSPACE_TREE_KEY, (tree) =>
          tree && withFavorite(tree, id, context.previous));
      }
      showToast({ text: failureText(error, favorite) });
    },
  });
}

export function useToggleFavorite() {
  return useMutation(favoriteOptions(useQueryClient()));
}
