import { createContext, useContext } from 'react';

import type { WorkspaceFolder } from '../../api/types';
import { buildsSomewhere, findFolder, managesFolder } from '../workspace/treeModel';

/** The one inline change open on a map page: a form, a menu's pick, a confirmation or the move dialog. */
export type Editing =
  | { kind: 'none' }
  /** A folder inside `parentId`; null is a project. */
  | { kind: 'new-folder'; parentId: number | null }
  | { kind: 'new-dashboard'; folderId: number }
  | { kind: 'rename-folder'; folderId: number }
  | { kind: 'confirm-folder'; folderId: number }
  | { kind: 'rename-dashboard'; dashboardId: number }
  | { kind: 'confirm-dashboard'; dashboardId: number }
  | { kind: 'move'; dashboardId: number }
  | { kind: 'copy'; dashboardId: number }
  | { kind: 'move-folder'; folderId: number };

export const NOT_EDITING: Editing = { kind: 'none' };

export interface EditingState {
  editing: Editing;
  edit: (next: Editing) => void;
  /** Projects are the admin's; folders and dashboards follow each folder's `can_build`. */
  admin: boolean;
}

export const EditingContext = createContext<EditingState>({ editing: NOT_EDITING, edit: () => undefined, admin: false });

export function useEditing(): EditingState {
  return useContext(EditingContext);
}

/**
 * What a dashboard's own menu asks of its folder page, which is where it happens under the dashboard's tile:
 * deleting lands there with the confirmation open, renaming with the name in its field.
 */
export type FolderPageState = { confirmDashboard: number } | { renameDashboard: number };

/** The change the folder page opens with, as the state it was reached with names it. */
export function openingChange(value: unknown): Editing {
  if (typeof value !== 'object' || value === null) {
    return NOT_EDITING;
  }
  if ('confirmDashboard' in value && typeof value.confirmDashboard === 'number') {
    return { kind: 'confirm-dashboard', dashboardId: value.confirmDashboard };
  }
  if ('renameDashboard' in value && typeof value.renameDashboard === 'number') {
    return { kind: 'rename-dashboard', dashboardId: value.renameDashboard };
  }
  return NOT_EDITING;
}

/**
 * Whether the change is theirs to make, whatever the address that asked for it: a new folder goes where they build,
 * a folder itself takes building above it, and the rest takes building somewhere.
 */
export function mayOpen(editing: Editing, admin: boolean, projects: readonly WorkspaceFolder[]): boolean {
  if (admin) {
    return true;
  }
  if (editing.kind === 'new-folder') {
    return editing.parentId !== null && findFolder(projects, editing.parentId)?.at(-1)?.can_build === true;
  }
  if (editing.kind === 'rename-folder' || editing.kind === 'confirm-folder' || editing.kind === 'move-folder') {
    const path = findFolder(projects, editing.folderId);
    return path !== null && managesFolder(path, false);
  }
  return buildsSomewhere(projects);
}

/** The state the sidebar's "مشروع جديد" sends the home page, which opens the strip that makes one. */
export const NEW_PROJECT_STATE = { newProject: true } as const;

export function isNewProjectState(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'newProject' in value && value.newProject === true;
}
