import type { WorkspaceDashboard, WorkspaceFolder, WorkspaceTree } from '../../api/types';
import { pathName, type FolderPath } from '../workspace/treeModel';

function marked(folder: WorkspaceFolder, dashboardId: number, favorite: boolean): WorkspaceFolder {
  return {
    ...folder,
    folders: folder.folders.map((inner) => marked(inner, dashboardId, favorite)),
    dashboards: folder.dashboards.map((dashboard) => (dashboard.id === dashboardId ? { ...dashboard, favorite } : dashboard)),
  };
}

/** The same tree with one dashboard's star set, so a toggle needs no reload. */
export function withFavorite(tree: WorkspaceTree, dashboardId: number, favorite: boolean): WorkspaceTree {
  return { ...tree, projects: tree.projects.map((project) => marked(project, dashboardId, favorite)) };
}

function holds(value: string, needle: string): boolean {
  return value.toLocaleLowerCase().includes(needle);
}

/** The dashboards of a folder whose names hold the text; all of them when the text is empty. */
export function dashboardsMatching(folder: WorkspaceFolder, text: string): WorkspaceDashboard[] {
  const needle = text.trim().toLocaleLowerCase();
  return needle === '' ? folder.dashboards : folder.dashboards.filter((dashboard) => holds(dashboard.title, needle));
}

/** The place of a dashboard on one line: "project › folder", without the project's name when there is one project. */
export function placeLine(path: FolderPath, onlyProject: boolean): string {
  return pathName(onlyProject && path.length > 1 ? path.slice(1) : path);
}

/** Past this many dashboards a folder's page offers the filter field. */
export const FILTER_DASHBOARDS_OVER = 8;
