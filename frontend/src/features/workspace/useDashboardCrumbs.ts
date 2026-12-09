import type { Crumb } from '../../components/Breadcrumbs';
import { findDashboard } from './treeModel';
import { useWorkspaceTree } from './useWorkspaceTree';

/** The folders down to a dashboard, project first, each leading to its page; empty until the tree has loaded. */
export function useDashboardCrumbs(dashboardId: number): Crumb[] {
  const tree = useWorkspaceTree();
  const found = tree.data === undefined ? null : findDashboard(tree.data.projects, dashboardId);
  return found === null ? [] : found.path.map((folder) => ({ label: folder.name, to: `/folders/${String(folder.id)}` }));
}
