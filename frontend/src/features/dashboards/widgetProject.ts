import type { WorkspaceProject } from '../../api/types';
import { findDashboard } from '../workspace/currentProject';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';

/**
 * The name of a card's project when it is not its dashboard's, else null.
 * Also null while either is unknown, so nothing flashes a wrong name.
 */
export function otherProjectName(
  widgetProjectId: number,
  dashboardProjectId: number | null,
  projects: readonly Pick<WorkspaceProject, 'id' | 'name'>[],
): string | null {
  if (dashboardProjectId === null || widgetProjectId === dashboardProjectId) {
    return null;
  }
  return projects.find((project) => project.id === widgetProjectId)?.name ?? null;
}

/**
 * Names each card's project for the board, from the tree the sidebar already
 * loaded. An admin's tree holds every project, so every name is found there.
 */
export function useProjectNames(dashboardId: number): (widgetProjectId: number) => string | null {
  const tree = useWorkspaceTree();
  const projects = tree.data?.projects ?? [];
  const own = findDashboard(projects, dashboardId)?.project.id ?? null;
  return (widgetProjectId) => otherProjectName(widgetProjectId, own, projects);
}
