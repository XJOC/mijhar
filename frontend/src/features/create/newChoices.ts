// What "جديد" offers on this page: admins create everything, and a person who
// builds somewhere creates folders, dashboards and cards there (PROJECT_PLAN
// 2.32). Which folders those are comes from the server, as `can_build`.
import type { WorkspaceDatabase, WorkspaceFolder } from '../../api/types';
import { authorable } from '../questions/access';
import { findDashboard, findFolder, folderOf, folderPaths, type FolderPath } from '../workspace/treeModel';

export type CardChoice =
  | { state: 'ready'; dashboardId: number; title: string }
  /** No dashboard is on screen. */
  | { state: 'closed' }
  /** The open dashboard sits in a folder they do not build in. */
  | { state: 'forbidden' };

export interface NewChoices {
  /** The folders a dashboard may be made in, in tree order. */
  buildable: FolderPath[];
  /** Where a new dashboard lands unless another is picked: the open folder, else the first. */
  dashboardFolder: FolderPath | undefined;
  card: CardChoice;
  /** Where a new question would be saved; null for a person who uses no database, who writes none. */
  question: { folder: FolderPath | undefined } | null;
  /**
   * Where a new folder may go, and the one picked at first: any folder for the admin, whose first one is a project
   * while there is none, and the folders they build in for anyone else.
   */
  folder: { parents: FolderPath[]; preset: FolderPath | undefined };
}

export interface Place {
  dashboardId: number | null;
  folderId: number | null;
}

/** A general question may still be available, but only the current database can supply its table. */
export function newSources(databases: readonly WorkspaceDatabase[], projectId: number | null, table: string | undefined) {
  const available = databases.filter((db) => db.is_active && authorable(db) && (!db.builder_only || db.kind === 'mysql'));
  const current = available.find((db) => db.id === projectId);
  const sqlDatabases = available.filter((db) => !db.builder_only);
  return {
    hasDatabase: available.length > 0,
    sqlDatabases,
    allowSql: projectId === null ? sqlDatabases.length > 0 : current !== undefined && !current.builder_only,
    source: current && { databaseId: current.id, table: current.kind === 'mysql' ? table ?? null : null },
  };
}

/** Null for a person who may create nothing, who then sees no button. */
export function newChoices(projects: readonly WorkspaceFolder[], admin: boolean, place: Place, usesDatabase: boolean): NewChoices | null {
  const all = folderPaths(projects);
  const builds = (path: FolderPath) => admin || folderOf(path).can_build === true;
  const buildable = all.filter((path) => !folderOf(path).path_only && builds(path));
  if (!admin && buildable.length === 0) {
    return null;
  }
  const open = place.dashboardId === null ? null : findDashboard(projects, place.dashboardId);
  const current = open?.path ?? (place.folderId === null ? null : findFolder(projects, place.folderId));
  const here = (path: FolderPath) => current !== null && folderOf(path).id === folderOf(current).id;
  let card: CardChoice = { state: 'closed' };
  if (open !== null) {
    card = builds(open.path) ? { state: 'ready', dashboardId: open.dashboard.id, title: open.dashboard.title } : { state: 'forbidden' };
  }
  const parents = admin ? all : buildable;
  const dashboardFolder = buildable.find(here) ?? buildable[0];
  return {
    buildable,
    dashboardFolder,
    card,
    // A question is saved beside the dashboards: in the open folder when they build there.
    question: usesDatabase ? { folder: dashboardFolder } : null,
    folder: { parents, preset: parents.find(here) ?? parents[0] },
  };
}

/** The editor of a new card on the dashboard, on the tab the address has open. */
export function newCardAddress(dashboardId: number, here: { pathname: string; search: string }): string {
  const dashboard = `/dashboards/${String(dashboardId)}`;
  const tab = here.pathname === dashboard ? new URLSearchParams(here.search).get('tab') : null;
  return `${dashboard}/cards/new${tab !== null && /^\d+$/.test(tab) ? `?tab=${tab}` : ''}`;
}

/** The editor of a new question in the folder, in the builder or straight into SQL on a chosen database. */
export function newQuestionAddress(folderId: number, options: { sql?: boolean; databaseId?: number; table?: string | null } = {}): string {
  const params = new URLSearchParams({ folder: String(folderId) });
  if (options.sql === true) {
    params.set('sql', '1');
  }
  if (options.databaseId !== undefined) {
    params.set('database', String(options.databaseId));
    if (!options.sql && options.table) {
      params.set('table', options.table);
    }
  }
  return `/questions/new?${params.toString()}`;
}
