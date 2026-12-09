import type { WorkspaceFolder, WorkspaceProject } from '../../api/types';
import { findFolder } from '../browse/browseModel';
import { findDashboard } from './currentProject';

/** The filter field heads the projects group past this many projects (DESIGN.md, Navigation). */
export const FILTER_PROJECTS_OVER = 8;
/** And the databases group past this many tables in the open database. */
export const FILTER_TABLES_OVER = 12;

export function projectKey(id: number): string {
  return `project:${String(id)}`;
}

/** What the route says of the projects tree: the open dashboard, folder page or project page. */
export interface TreePlace {
  dashboardId: number | null;
  folderId: number | null;
  browseProjectId: number | null;
}

/** The project the person is in, if any: the one that holds the open dashboard or folder, or whose page is open. The only one that starts open. */
export function defaultOpen(projects: readonly WorkspaceProject[], place: TreePlace): Set<string> {
  const byDashboard = place.dashboardId === null ? null : findDashboard(projects, place.dashboardId)?.project;
  const byFolder = place.folderId === null ? null : findFolder(projects, place.folderId)?.project;
  const current = byDashboard ?? byFolder ?? projects.find((project) => project.id === place.browseProjectId);
  return new Set(current === undefined ? [] : [projectKey(current.id)]);
}

/** A folder lists its dashboards in the sidebar only while one of them is open. */
export function holdsOpenDashboard(folder: WorkspaceFolder, dashboardId: number | null): boolean {
  return dashboardId !== null && folder.dashboards.some((dashboard) => dashboard.id === dashboardId);
}

export function dashboardCount(folders: readonly WorkspaceFolder[]): number {
  return folders.reduce((sum, folder) => sum + folder.dashboards.length, 0);
}

function holds(value: string, needle: string): boolean {
  return value.toLocaleLowerCase().includes(needle);
}

/**
 * Projects, folders and dashboards whose name holds the text. A project or
 * folder that matches keeps everything in it; otherwise only what matches
 * stays, with the folders that hold it.
 */
export function filterProjects(projects: readonly WorkspaceProject[], text: string): WorkspaceProject[] {
  const needle = text.trim().toLocaleLowerCase();
  if (needle === '') {
    return [...projects];
  }
  return projects.flatMap((project) => {
    if (holds(project.name, needle)) {
      return [project];
    }
    const folders = project.folders.flatMap((folder) => {
      if (holds(folder.name, needle)) {
        return [folder];
      }
      const dashboards = folder.dashboards.filter((dashboard) => holds(dashboard.title, needle));
      return dashboards.length === 0 ? [] : [{ ...folder, dashboards }];
    });
    return folders.length === 0 ? [] : [{ ...project, folders }];
  });
}

/** Where a row sits against the path down to the open item: before it, on it, or off it. */
export type Trace = 'pre' | 'on' | 'none';

/** The trace of each child, given the index of the one the path runs through (-1 when none). */
export function traces(count: number, onIndex: number): Trace[] {
  return Array.from({ length: count }, (_, index): Trace => {
    if (onIndex < 0 || index > onIndex) {
      return 'none';
    }
    return index === onIndex ? 'on' : 'pre';
  });
}
