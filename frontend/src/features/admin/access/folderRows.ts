import { pathTo, withAncestors, type FolderIndex, type FolderNode } from '../roles/folderIndex';
import { matchesName } from '../roles/treeRows';

export interface FolderRowsState {
  search: string;
  /** Folders opened or closed by hand. */
  open: ReadonlyMap<number, boolean>;
  chosen: number | null;
}

export interface FolderListRow {
  node: FolderNode;
  expandable: boolean;
  open: boolean;
}

/**
 * The folder tree as the lines it shows, in order. Projects start open, deeper folders closed; the way to the
 * chosen folder is open unless closed by hand. A search shows the matches with the folders above them.
 */
export function folderRows(index: FolderIndex, { search, open, chosen }: FolderRowsState): FolderListRow[] {
  const searching = search.trim() !== '';
  const matched = searching ? index.ids.filter((id) => matchesName(index.nodes.get(id)?.name ?? '', search)) : [];
  const reaches = withAncestors(index, matched);
  const toChosen = new Set(chosen === null ? [] : pathTo(index, chosen).slice(0, -1).map((node) => node.id));
  const walk = (id: number): FolderListRow[] => {
    const node = index.nodes.get(id);
    if (node === undefined || (searching && !reaches.has(id))) {
      return [];
    }
    const children = searching ? node.children.filter((child) => reaches.has(child)) : node.children;
    const isOpen = children.length > 0 && (searching || (open.get(id) ?? (node.depth === 0 || toChosen.has(id))));
    return [{ node, expandable: children.length > 0, open: isOpen }, ...(isOpen ? children.flatMap(walk) : [])];
  };
  return index.roots.flatMap(walk);
}
