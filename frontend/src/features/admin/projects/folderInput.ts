import type { Folder, FolderUpdate, NewFolder } from '../../../api/types';
import { isBlank, type FieldErrors } from '../validate';

export function validateFolderName(name: string): FieldErrors<'name'> {
  return isBlank(name) ? { name: 'form.required' } : {};
}

/** A new folder goes after the last one. */
export function toNewFolder(projectId: number, name: string, folders: readonly Folder[]): NewFolder {
  const sortOrder = folders.reduce((next, folder) => Math.max(next, folder.sort_order + 1), 0);
  return { project_id: projectId, name: name.trim(), sort_order: sortOrder };
}

export interface FolderChange {
  id: number;
  body: FolderUpdate;
}

/**
 * Moves the folder at `index` one step up (-1) or down (+1). Folders may
 * share a sort_order (it defaults to 0), so swapping two values is not
 * enough: the list is renumbered 0, 1, 2… and only the folders whose number
 * changed are sent.
 */
export function moveFolder(folders: readonly Folder[], index: number, step: -1 | 1): FolderChange[] {
  const target = index + step;
  const moving = folders[index];
  const other = folders[target];
  if (moving === undefined || other === undefined) {
    return [];
  }
  const order = [...folders];
  order[index] = other;
  order[target] = moving;
  return order.flatMap((folder, position) =>
    folder.sort_order === position ? [] : [{ id: folder.id, body: { name: folder.name, sort_order: position } }],
  );
}
