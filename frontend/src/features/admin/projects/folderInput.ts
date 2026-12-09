import type { Folder, FolderFields } from '../../../api/types';

/** The folders of one parent in the order the server lists them: sort_order, then name, then id. */
export function siblingsOf(folders: readonly Folder[], parentId: number | null): Folder[] {
  const byName = (a: Folder, b: Folder) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return folders.filter((folder) => folder.parent_id === parentId).sort((a, b) => a.sort_order - b.sort_order || byName(a, b) || a.id - b.id);
}

function after(folders: readonly Folder[], parentId: number | null): number {
  return siblingsOf(folders, parentId).reduce((next, folder) => Math.max(next, folder.sort_order + 1), 0);
}

/** A new folder goes after the last one of its parent. */
export function toNewFolder(parentId: number | null, name: string, folders: readonly Folder[]): FolderFields {
  return { parent_id: parentId, name: name.trim(), sort_order: after(folders, parentId) };
}

/** A folder moved to another parent keeps its name and goes after the last one there. */
export function toMovedFolder(folder: Folder, parentId: number | null, folders: readonly Folder[]): FolderFields {
  return { parent_id: parentId, name: folder.name, sort_order: after(folders, parentId) };
}

export type FolderMove = 'up' | 'down';

/**
 * The folders whose order changes when `id` moves one place among its
 * siblings. They are numbered by place, so folders that share one number still
 * show the swap. Nothing changes at either end.
 */
export function reorderFolder(folders: readonly Folder[], id: number, move: FolderMove): (FolderFields & { id: number })[] {
  const parentId = folders.find((folder) => folder.id === id)?.parent_id ?? null;
  const listed = siblingsOf(folders, parentId);
  const from = listed.findIndex((folder) => folder.id === id);
  const to = move === 'up' ? from - 1 : from + 1;
  const [moved] = from < 0 ? [] : listed.splice(from, 1);
  if (moved === undefined || to < 0 || to > listed.length) {
    return [];
  }
  listed.splice(to, 0, moved);
  return listed.flatMap((folder, place) =>
    folder.sort_order === place ? [] : [{ id: folder.id, parent_id: folder.parent_id, name: folder.name, sort_order: place }],
  );
}
