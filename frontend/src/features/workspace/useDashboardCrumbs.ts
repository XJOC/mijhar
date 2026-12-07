import type { Crumb } from '../../components/Breadcrumbs';
import { findDashboard } from './currentProject';
import { useWorkspaceTree } from './useWorkspaceTree';

/** Project, then folder, for a dashboard; empty until the tree has loaded. */
export function useDashboardCrumbs(dashboardId: number): Crumb[] {
  const tree = useWorkspaceTree();
  const found = tree.data === undefined ? null : findDashboard(tree.data.projects, dashboardId);
  if (found === null) {
    return [];
  }
  return [{ label: found.project.name }, { label: found.folder.name }];
}
