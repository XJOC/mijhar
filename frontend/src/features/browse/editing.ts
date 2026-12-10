import { createContext, useContext } from 'react';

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
  | { kind: 'move-folder'; folderId: number };

export const NOT_EDITING: Editing = { kind: 'none' };

export interface EditingState {
  editing: Editing;
  edit: (next: Editing) => void;
  /** Folders, projects and their order are the admin's; what is done to dashboards follows each folder's `can_build`. */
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

/** The state the sidebar's "مشروع جديد" sends the home page, which opens the strip that makes one. */
export const NEW_PROJECT_STATE = { newProject: true } as const;

export function isNewProjectState(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'newProject' in value && value.newProject === true;
}
