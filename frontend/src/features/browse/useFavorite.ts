import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiGet, apiSend } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { RecentView } from '../../api/navigation';
import type { WorkspaceTree } from '../../api/types';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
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

/**
 * Stars or un-stars a dashboard. The star changes in the loaded tree at once and
 * goes back when the server refuses, so no list is asked for again.
 */
export function useToggleFavorite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: Toggle) => apiSend<never>(favorite ? 'PUT' : 'DELETE', `/me/favorites/${String(id)}`),
    onMutate: async ({ id, favorite }) => {
      await queryClient.cancelQueries({ queryKey: WORKSPACE_TREE_KEY });
      const before = queryClient.getQueryData<WorkspaceTree>(WORKSPACE_TREE_KEY);
      if (before !== undefined) {
        queryClient.setQueryData<WorkspaceTree>(WORKSPACE_TREE_KEY, withFavorite(before, id, favorite));
      }
      return { before };
    },
    onError: (error, variables, context) => {
      if (context?.before !== undefined) {
        queryClient.setQueryData<WorkspaceTree>(WORKSPACE_TREE_KEY, context.before);
      }
      showToast({ text: failureText(error, variables.favorite) });
    },
  });
}
