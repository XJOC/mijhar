import { pathTo, underIds, withAncestors, type FolderIndex, type FolderNode } from '../roles/folderIndex';
import { accessMap, accessOf, combined, type Access, type Grants } from '../roles/grants';
import { matchesName } from '../roles/treeRows';

// A person is their role's grants and, on top, what was added for them alone.
// These word that for the screen; the server decides what it opens.

/**
 * Why a row has a grant of its own: the role's, an added one, or an added one
 * the role already covers. Null on a folder that is only above a grant.
 */
export type Given = 'role' | 'extra' | 'covered' | null;

export interface PointRow {
  node: FolderNode;
  level: Access;
  given: Given;
  /** Something was added here that gives nothing the role does not. */
  repeated: boolean;
  /** For a covered addition, the folder the role grants it on. */
  from: string | null;
  rows: PointRow[];
}

/** The grant points and the folders above them, nothing else: what is under a grant is already said by it. */
export function pointRows(index: FolderIndex, role: Grants, extra: Grants): PointRow[] {
  const roleAccess = accessMap(index, role.folders);
  const effective = accessMap(index, combined(role, extra).folders);
  const shown = withAncestors(index, [...role.folders.keys(), ...extra.folders.keys()]);

  function rowOf(id: number): PointRow[] {
    const node = index.nodes.get(id);
    if (node === undefined || !shown.has(id)) {
      return [];
    }
    const added = extra.folders.has(id);
    const repeated = added && accessOf(roleAccess, id).level !== 'no';
    const given: Given = role.folders.has(id) ? 'role' : added ? (repeated ? 'covered' : 'extra') : null;
    const source = given === 'covered' ? accessOf(roleAccess, id).source : null;
    return [{ node, level: accessOf(effective, id).level, given, repeated, from: source === null ? null : (index.nodes.get(source)?.name ?? null), rows: node.children.flatMap(rowOf) }];
  }

  return index.roots.flatMap(rowOf);
}

export interface Why {
  /** The project down to the folder itself. */
  path: FolderNode[];
  level: Access;
  fromRole: boolean;
  /** The granted folder that gives the access; null when none does. */
  via: number | null;
  /** Not seen, but named as the way to a granted folder under it. */
  namedOnly: boolean;
}

/** The most answers a search shows; typing more of the name narrows them. */
export const HITS_SHOWN = 8;

/** "Why do they see this folder", for each folder whose name holds the text, the seen ones first. */
export function whys(index: FolderIndex, role: Grants, extra: Grants, search: string): { shown: Why[]; total: number } {
  const roleAccess = accessMap(index, role.folders);
  const extraAccess = accessMap(index, extra.folders);
  const effective = accessMap(index, combined(role, extra).folders);
  const found = index.ids
    .filter((id) => matchesName(index.nodes.get(id)?.name ?? '', search))
    .sort((a, b) => Number(accessOf(effective, b).level !== 'no') - Number(accessOf(effective, a).level !== 'no'));
  const shown = found.slice(0, HITS_SHOWN).map((id): Why => {
    const { level, grantBelow } = accessOf(effective, id);
    const byRole = accessOf(roleAccess, id).level;
    // The role answers where it gives as much as anything added does.
    const fromRole = byRole !== 'no' && (byRole === 'build' || accessOf(extraAccess, id).level !== 'build');
    const via = level === 'no' ? null : accessOf(fromRole ? roleAccess : extraAccess, id).source;
    return { path: pathTo(index, id), level, fromRole, via, namedOnly: level === 'no' && grantBelow };
  });
  return { shown, total: found.length };
}

export interface Choice {
  node: FolderNode;
  /** Already seen: ticked and fixed, and what is under it is not listed. */
  seen: boolean;
}

/** Every folder that can still be added, in the tree's order. */
export function choices(index: FolderIndex, effective: Grants): Choice[] {
  const access = accessMap(index, effective.folders);
  const inside = new Set(index.ids.filter((id) => accessOf(access, id).above !== 'no'));
  return index.ids.flatMap((id) => {
    const node = index.nodes.get(id);
    return node === undefined || inside.has(id) ? [] : [{ node, seen: accessOf(access, id).level !== 'no' }];
  });
}

/** The chosen folders that no other chosen one already holds. */
export function highestChosen(index: FolderIndex, chosen: ReadonlySet<number>): number[] {
  const held = new Set([...chosen].flatMap((id) => underIds(index, id)));
  return index.ids.filter((id) => chosen.has(id) && !held.has(id));
}
