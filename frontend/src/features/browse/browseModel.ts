import type { WorkspaceDashboard, WorkspaceFolder, WorkspaceProject, WorkspaceTree } from '../../api/types';

/** A dashboard with the project and folder that hold it. */
export interface Placed {
  dashboard: WorkspaceDashboard;
  folder: WorkspaceFolder;
  project: WorkspaceProject;
}

/** Every dashboard of the tree, in tree order. */
export function allDashboards(projects: readonly WorkspaceProject[]): Placed[] {
  return projects.flatMap((project) =>
    project.folders.flatMap((folder) => folder.dashboards.map((dashboard) => ({ dashboard, folder, project }))),
  );
}

export function findFolder(projects: readonly WorkspaceProject[], folderId: number) {
  for (const project of projects) {
    const folder = project.folders.find((item) => item.id === folderId);
    if (folder !== undefined) {
      return { project, folder };
    }
  }
  return null;
}

/** The same tree with one dashboard's star set, so a toggle needs no reload. */
export function withFavorite(tree: WorkspaceTree, dashboardId: number, favorite: boolean): WorkspaceTree {
  return {
    projects: tree.projects.map((project) => ({
      ...project,
      folders: project.folders.map((folder) => ({
        ...folder,
        dashboards: folder.dashboards.map((dashboard) => (dashboard.id === dashboardId ? { ...dashboard, favorite } : dashboard)),
      })),
    })),
  };
}

function holds(value: string, needle: string): boolean {
  return value.toLocaleLowerCase().includes(needle);
}

/** The dashboards of a folder whose names hold the text; all of them when the text is empty. */
export function dashboardsMatching(folder: WorkspaceFolder, text: string): WorkspaceDashboard[] {
  const needle = text.trim().toLocaleLowerCase();
  return needle === '' ? folder.dashboards : folder.dashboards.filter((dashboard) => holds(dashboard.title, needle));
}

/** The place of a dashboard on one line: "project › folder", or the folder alone when there is one project. */
export function placeLine(project: WorkspaceProject, folder: WorkspaceFolder, onlyProject: boolean): string {
  return onlyProject ? folder.name : `${project.name} › ${folder.name}`;
}

/** Past this many dashboards a project's map offers the filter field. */
export const FILTER_DASHBOARDS_OVER = 8;
