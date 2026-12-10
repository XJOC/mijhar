// What "جديد" offers on this page: admins create everything, and a person who
// builds somewhere creates dashboards and cards there (PROJECT_PLAN 2.28).
// Which folders those are comes from the server, as `can_build`.
import type { WorkspaceFolder } from '../../api/types';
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
  /** Admins only: where a new folder may go (any folder), and the one picked at first; none while there is no folder. */
  folder: { parents: FolderPath[]; preset: FolderPath | undefined } | null;
}

export interface Place {
  dashboardId: number | null;
  folderId: number | null;
}

/** Null for a person who may create nothing, who then sees no button. */
export function newChoices(projects: readonly WorkspaceFolder[], admin: boolean, place: Place): NewChoices | null {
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
  return {
    buildable,
    dashboardFolder: buildable.find(here) ?? buildable[0],
    card,
    folder: admin ? { parents: all, preset: all.find(here) ?? all[0] } : null,
  };
}

/** The editor of a new card on the dashboard, on the tab the address has open. */
export function newCardAddress(dashboardId: number, here: { pathname: string; search: string }): string {
  const dashboard = `/dashboards/${String(dashboardId)}`;
  const tab = here.pathname === dashboard ? new URLSearchParams(here.search).get('tab') : null;
  return `${dashboard}/cards/new${tab !== null && /^\d+$/.test(tab) ? `?tab=${tab}` : ''}`;
}
