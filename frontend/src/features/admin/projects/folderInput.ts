import type { Folder, NewFolder } from '../../../api/types';

/** A new folder goes after the last one. */
export function toNewFolder(projectId: number, name: string, folders: readonly Folder[]): NewFolder {
  const sortOrder = folders.reduce((next, folder) => Math.max(next, folder.sort_order + 1), 0);
  return { project_id: projectId, name: name.trim(), sort_order: sortOrder };
}
