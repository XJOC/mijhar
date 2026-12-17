// What a person may do with saved questions. The server holds them to it; this only decides what is offered.

import type { WorkspaceDatabase, WorkspaceFolder } from '../../api/types';
import { allDashboards, folderOf, folderPaths, type FolderPath, type Placed } from '../workspace/treeModel';

export function authorable(database: Pick<WorkspaceDatabase, 'field_scope'>): boolean {
  return database.field_scope === undefined || database.field_scope === 'all';
}

/** The tree also lists sources granted for browsing alone. */
export function usesDatabase(admin: boolean, databases: readonly Pick<WorkspaceDatabase, 'id' | 'field_scope'>[], databaseId: number): boolean {
  return admin || databases.some((database) => database.id === databaseId && authorable(database));
}

/** The folders a question may be saved in: those they build in. */
export function questionFolders(projects: readonly WorkspaceFolder[], admin: boolean): FolderPath[] {
  return folderPaths(projects).filter((path) => !folderOf(path).path_only && (admin || folderOf(path).can_build === true));
}

/** The dashboards a card may be added to: those in folders they build in. */
export function buildableDashboards(projects: readonly WorkspaceFolder[], admin: boolean): Placed[] {
  return allDashboards(projects).filter(({ path }) => admin || folderOf(path).can_build === true);
}
