import type { WorkspaceDashboard, WorkspaceDatabase, WorkspaceFolder } from '../../api/types';

/** Include closed branches, but stop as soon as the ninth searchable item is found. */
export function needsTreeFilter(projects: readonly WorkspaceFolder[]): boolean {
  let remaining = 8;
  function exceedsLimit(folder: WorkspaceFolder): boolean {
    remaining -= 1 + folder.dashboards.length;
    return remaining < 0 || folder.folders.some(exceedsLimit);
  }
  return projects.some(exceedsLimit);
}

/** Who has a way to the databases: whoever may browse one, and an admin, who adds the first. */
export function seesDatabases(databases: readonly WorkspaceDatabase[], admin: boolean): boolean {
  return admin || databases.length > 0;
}

export function folderKey(id: number): string {
  return `folder:${String(id)}`;
}

/** A folder and the folders above it: its project first, the folder itself last. Never empty. */
export type FolderPath = readonly [WorkspaceFolder, ...WorkspaceFolder[]];

export function projectOf(path: FolderPath): WorkspaceFolder {
  return path[0];
}

export function folderOf(path: FolderPath): WorkspaceFolder {
  return path[path.length - 1] ?? path[0];
}

/** "المتجر › المبيعات › الرياض": where a folder is, in words. */
export function pathName(path: readonly Pick<WorkspaceFolder, 'name'>[]): string {
  return path.map((folder) => folder.name).join(' › ');
}

/** The path of every folder, in tree order: a folder comes before what is in it. */
export function folderPaths(projects: readonly WorkspaceFolder[]): FolderPath[] {
  const walk = (path: FolderPath): FolderPath[] => [path, ...folderOf(path).folders.flatMap((inner) => walk([...path, inner]))];
  return projects.flatMap((project) => walk([project]));
}

export function findFolder(projects: readonly WorkspaceFolder[], folderId: number): FolderPath | null {
  return folderPaths(projects).find((path) => folderOf(path).id === folderId) ?? null;
}

/** A dashboard with the folders that hold it. */
export interface Placed {
  dashboard: WorkspaceDashboard;
  path: FolderPath;
}

/** Every dashboard of the tree, folder by folder in tree order. */
export function allDashboards(projects: readonly WorkspaceFolder[]): Placed[] {
  return folderPaths(projects).flatMap((path) => folderOf(path).dashboards.map((dashboard) => ({ dashboard, path })));
}

export function findDashboard(projects: readonly WorkspaceFolder[], dashboardId: number): Placed | null {
  return allDashboards(projects).find((placed) => placed.dashboard.id === dashboardId) ?? null;
}

/** Whether the user builds anywhere, which opens the build pages. */
export function buildsSomewhere(projects: readonly WorkspaceFolder[]): boolean {
  return folderPaths(projects).some((path) => folderOf(path).can_build === true);
}

/** Renaming, ordering, moving and deleting a folder take building in the one above it; a project is the admin's. */
export function managesFolder(path: FolderPath, admin: boolean): boolean {
  return admin || path.at(-2)?.can_build === true;
}

/** The dashboards in the folder and in every folder under it. */
export function dashboardCount(folder: WorkspaceFolder): number {
  return folder.folders.reduce((sum, inner) => sum + dashboardCount(inner), folder.dashboards.length);
}

/** The saved questions in the folder and in every folder under it. */
export function questionCount(folder: WorkspaceFolder): number {
  return folder.folders.reduce((sum, inner) => sum + questionCount(inner), folder.question_count ?? 0);
}

/** What the route says of the projects tree: the open dashboard or folder page. */
export interface TreePlace {
  dashboardId: number | null;
  folderId: number | null;
}

/** The ids on the way to the open dashboard or folder, its own folder included; empty when neither is open. */
export function openPath(projects: readonly WorkspaceFolder[], place: TreePlace): Set<number> {
  const byDashboard = place.dashboardId === null ? null : findDashboard(projects, place.dashboardId)?.path;
  const byFolder = place.folderId === null ? null : findFolder(projects, place.folderId);
  return new Set((byDashboard ?? byFolder ?? []).map((folder) => folder.id));
}

function holds(value: string, needle: string): boolean {
  return value.toLocaleLowerCase().includes(needle);
}

/** The folder cut down to what holds the text: all of it when its own name does. Null when nothing does. */
function pruned(folder: WorkspaceFolder, needle: string): WorkspaceFolder | null {
  if (holds(folder.name, needle)) {
    return folder;
  }
  const folders = folder.folders.flatMap((inner) => pruned(inner, needle) ?? []);
  const dashboards = folder.dashboards.filter((dashboard) => holds(dashboard.title, needle));
  return folders.length === 0 && dashboards.length === 0 ? null : { ...folder, folders, dashboards };
}

/**
 * Folders and dashboards whose name holds the text, at any depth. A folder
 * that matches keeps everything in it; otherwise only what matches stays,
 * with the folders that hold it.
 */
export function filterProjects(projects: readonly WorkspaceFolder[], text: string): WorkspaceFolder[] {
  const needle = text.trim().toLocaleLowerCase();
  if (needle === '') {
    return [...projects];
  }
  return projects.flatMap((project) => pruned(project, needle) ?? []);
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
