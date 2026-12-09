import type { Crumb } from '../../components/Breadcrumbs';
import { findDashboard } from './currentProject';
import { useWorkspaceTree } from './useWorkspaceTree';

/** Project, then folder, for a dashboard, each leading to its map; empty until the tree has loaded. */
export function useDashboardCrumbs(dashboardId: number): Crumb[] {
  const tree = useWorkspaceTree();
  const found = tree.data === undefined ? null : findDashboard(tree.data.projects, dashboardId);
  if (found === null) {
    return [];
  }
  return [
    { label: found.project.name, to: `/projects/${String(found.project.id)}` },
    { label: found.folder.name, to: `/folders/${String(found.folder.id)}` },
  ];
}
