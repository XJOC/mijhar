import { apiSend } from '../../api/client';
import type { Dashboard, DashboardUpdate } from '../../api/types';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';

/** PUT replaces the whole dashboard, so each editor section sends the saved parts back unchanged. */
export function useSaveDashboard(id: number) {
  return useAdminMutation(
    (body: DashboardUpdate) => apiSend<Dashboard>('PUT', `/admin/dashboards/${String(id)}`, body),
    [dashboardQueryKey(id), WORKSPACE_TREE_KEY],
  );
}
