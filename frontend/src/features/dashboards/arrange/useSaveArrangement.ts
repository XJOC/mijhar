import { useQueryClient } from '@tanstack/react-query';

import { apiSend, ApiError } from '../../../api/client';
import type { Arrangement } from '../../../api/types';
import { useAdminMutation } from '../../admin/adminQueries';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { dashboardQueryKey } from '../useDashboard';
import { fold, type Box } from './placement';

export interface SaveState {
  pending: boolean;
  error: Error | null;
  /** The tab's cards are no longer the ones that were arranged. */
  conflict: boolean;
  /** Reads the dashboard again and starts over on it. */
  reload: () => void;
}

export function arrangementOf(tabId: number | null, boxes: readonly Box[]): Arrangement {
  return { tab_id: tabId, widgets: fold(boxes).map(({ id, col, row, width, height }) => ({ id, col, row, width, height })) };
}

export function putArrangement(dashboardId: number, body: Arrangement) {
  return apiSend<never>('PUT', `/admin/dashboards/${String(dashboardId)}/arrangement`, body);
}

/**
 * The one request that stores a tab's places. The dashboard is read again before it counts as done. A failure
 * is shown only while the cards are still where they were sent: a change after it starts a new attempt.
 */
export function useSaveArrangement(dashboardId: number, tabId: number | null, onReload: () => void) {
  const queryClient = useQueryClient();
  const mutation = useAdminMutation(
    (boxes: readonly Box[]) => putArrangement(dashboardId, arrangementOf(tabId, boxes)),
    [dashboardQueryKey(dashboardId), WORKSPACE_TREE_KEY],
  );
  const stateFor = (boxes: readonly Box[]): SaveState => {
    const error = mutation.variables === boxes ? mutation.error : null;
    return {
      pending: mutation.isPending,
      error,
      conflict: error instanceof ApiError && error.code === 'conflict',
      reload: () => {
        void queryClient.invalidateQueries({ queryKey: dashboardQueryKey(dashboardId) }).then(onReload);
      },
    };
  };
  return { pending: mutation.isPending, stateFor, save: mutation.mutate };
}
