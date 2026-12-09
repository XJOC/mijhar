import type { WorkspaceFolder, WorkspaceProject } from '../../api/types';
import { findDashboard } from './currentProject';

/** The filter field heads the dashboards column past this many projects (DESIGN.md, Navigation). */
export const FILTER_PROJECTS_OVER = 8;
/** And the data column past this many tables in the open database. */
export const FILTER_TABLES_OVER = 12;

export function projectKey(id: number): string {
  return `project:${String(id)}`;
}

export function folderKey(id: number): string {
  return `folder:${String(id)}`;
}

/** The project and folder holding the open dashboard: the only branch that starts open. */
export function defaultOpen(projects: readonly WorkspaceProject[], dashboardId: number | null): Set<string> {
  const found = dashboardId === null ? null : findDashboard(projects, dashboardId);
  return new Set(found === null ? [] : [projectKey(found.project.id), folderKey(found.folder.id)]);
}

export function dashboardCount(folders: readonly WorkspaceFolder[]): number {
  return folders.reduce((sum, folder) => sum + folder.dashboards.length, 0);
}

function holds(value: string, needle: string): boolean {
  return value.toLocaleLowerCase().includes(needle);
}

/**
 * Projects and dashboards whose name holds the text. A project that matches
 * keeps everything in it; otherwise only the dashboards that match stay, with
 * the folders that hold them.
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
    const folders = project.folders
      .map((folder) => ({ ...folder, dashboards: folder.dashboards.filter((dashboard) => holds(dashboard.title, needle)) }))
      .filter((folder) => folder.dashboards.length > 0);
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
