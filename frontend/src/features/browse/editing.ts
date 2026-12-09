import { createContext, useContext } from 'react';

/** The one inline change open on a map page: a form, a menu's pick, a confirmation or the move dialog. */
export type Editing =
  | { kind: 'none' }
  | { kind: 'new-folder' }
  | { kind: 'new-dashboard'; folderId: number }
  | { kind: 'rename-folder'; folderId: number }
  | { kind: 'confirm-folder'; folderId: number }
  | { kind: 'rename-dashboard'; dashboardId: number }
  | { kind: 'confirm-dashboard'; dashboardId: number }
  | { kind: 'move'; dashboardId: number };

export const NOT_EDITING: Editing = { kind: 'none' };

export interface EditingState {
  editing: Editing;
  edit: (next: Editing) => void;
  /** Only an admin changes things; a viewer's pages draw no menu and no create button. */
  canEdit: boolean;
}

export const EditingContext = createContext<EditingState>({ editing: NOT_EDITING, edit: () => undefined, canEdit: false });

export function useEditing(): EditingState {
  return useContext(EditingContext);
}

/** The state a delete asks for on the folder page: the dashboard's "حذف اللوحة" lands there with its confirmation open. */
export interface FolderPageState {
  confirmDashboard: number;
}

export function isFolderPageState(value: unknown): value is FolderPageState {
  return typeof value === 'object' && value !== null && 'confirmDashboard' in value && typeof value.confirmDashboard === 'number';
}
