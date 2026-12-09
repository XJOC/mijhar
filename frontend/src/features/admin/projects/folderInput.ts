import type { Folder, FolderUpdate, NewFolder } from '../../../api/types';

/** A new folder goes after the last one. */
export function toNewFolder(projectId: number, name: string, folders: readonly Folder[]): NewFolder {
  const sortOrder = folders.reduce((next, folder) => Math.max(next, folder.sort_order + 1), 0);
  return { project_id: projectId, name: name.trim(), sort_order: sortOrder };
}

export type FolderMove = 'up' | 'down';

/**
 * The folders whose order changes when `id` moves one place, in the order the server lists them
 * (sort_order, then id). Folders are numbered by place, so a project whose folders all share one
 * number still shows the swap. Nothing changes at either end.
 */
export function moveFolder(folders: readonly Folder[], id: number, move: FolderMove): (FolderUpdate & { id: number })[] {
  const listed = [...folders].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const from = listed.findIndex((folder) => folder.id === id);
  const to = move === 'up' ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= listed.length) {
    return [];
  }
  const placed = [...listed];
  const [moved] = placed.splice(from, 1);
  if (moved === undefined) {
    return [];
  }
  placed.splice(to, 0, moved);
  return placed.flatMap((folder, place) => (folder.sort_order === place ? [] : [{ id: folder.id, name: folder.name, sort_order: place }]));
}
