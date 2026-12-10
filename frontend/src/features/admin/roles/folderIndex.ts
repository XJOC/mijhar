import type { WorkspaceFolder } from '../../../api/types';

export interface FolderNode {
  id: number;
  name: string;
  /** Null for a project. */
  parent: number | null;
  depth: number;
  children: readonly number[];
  /** How many folders are under it, at any depth. */
  under: number;
}

/** The workspace tree by id, so a screen asks about any folder without walking the tree again. */
export interface FolderIndex {
  nodes: ReadonlyMap<number, FolderNode>;
  roots: readonly number[];
  /** Every folder in the tree's order, a folder before what is in it. */
  ids: readonly number[];
}

export function indexFolders(projects: readonly WorkspaceFolder[]): FolderIndex {
  const nodes = new Map<number, FolderNode>();
  const ids: number[] = [];
  function add(folder: WorkspaceFolder, parent: number | null, depth: number): number {
    const node = { id: folder.id, name: folder.name, parent, depth, children: folder.folders.map((inner) => inner.id), under: 0 };
    nodes.set(folder.id, node);
    ids.push(folder.id);
    node.under = folder.folders.reduce((sum, inner) => sum + 1 + add(inner, folder.id, depth + 1), 0);
    return node.under;
  }
  projects.forEach((project) => add(project, null, 0));
  return { nodes, roots: projects.map((project) => project.id), ids };
}

/** The folder and those above it, the project first. */
export function pathTo(index: FolderIndex, id: number): FolderNode[] {
  const path: FolderNode[] = [];
  for (let node = index.nodes.get(id); node !== undefined; node = node.parent === null ? undefined : index.nodes.get(node.parent)) {
    path.unshift(node);
  }
  return path;
}

/** Every folder under `id`, at any depth, in the tree's order. */
export function underIds(index: FolderIndex, id: number): number[] {
  return (index.nodes.get(id)?.children ?? []).flatMap((child) => [child, ...underIds(index, child)]);
}

/** `ids` with every folder above each of them: the folders a tree must show to reach them. */
export function withAncestors(index: FolderIndex, ids: Iterable<number>): Set<number> {
  const found = new Set<number>();
  for (const id of ids) {
    for (let at: number | null = id; at !== null && !found.has(at); at = index.nodes.get(at)?.parent ?? null) {
      found.add(at);
    }
  }
  return found;
}
