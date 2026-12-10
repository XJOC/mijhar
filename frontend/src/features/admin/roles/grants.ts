import type { RoleGrants, RoleInput } from '../../../api/types';
import type { FolderIndex } from './folderIndex';

// What a role or a person is granted, and what that says about each folder. The
// server decides who may do what (rbac.rs); this only words it ahead of a save.

export type Level = 'view' | 'build';
export type Access = 'no' | Level;

/** A grant on a folder holds for everything under it; a database is granted on its own. */
export interface Grants {
  folders: ReadonlyMap<number, Level>;
  databases: ReadonlySet<number>;
}

export const NO_GRANTS: Grants = { folders: new Map(), databases: new Set() };

export function grantsOf(role: RoleGrants): Grants {
  return {
    folders: new Map(role.folders.map((grant) => [grant.folder_id, grant.can_build ? 'build' : 'view'])),
    databases: new Set(role.databases.map((grant) => grant.project_id)),
  };
}

const RANK: Record<Access, number> = { no: 0, view: 1, build: 2 };

function stronger(a: Access, b: Access): Access {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Two sets of grants together: a person's own on top of their role's. */
export function combined(a: Grants, b: Grants): Grants {
  const folders = new Map(a.folders);
  for (const [id, level] of b.folders) {
    folders.set(id, folders.get(id) === 'build' ? 'build' : level);
  }
  return { folders, databases: new Set([...a.databases, ...b.databases]) };
}

export interface FolderAccess {
  /** What the folder's own grant and those above it give. */
  level: Access;
  /** What the folders above it give. */
  above: Access;
  /** The nearest folder, itself or above it, whose own grant gives `level`; null with none. */
  source: number | null;
  /** Some folder under it has a grant of its own. */
  grantBelow: boolean;
}

const NOTHING: FolderAccess = { level: 'no', above: 'no', source: null, grantBelow: false };

/** Every folder's access, in two passes over the tree, so a screen of 500 folders asks no folder twice. */
export function accessMap(index: FolderIndex, folders: Grants['folders']): ReadonlyMap<number, FolderAccess> {
  const found = new Map<number, FolderAccess>();
  for (const id of index.ids) {
    const parent = found.get(index.nodes.get(id)?.parent ?? -1) ?? NOTHING;
    const own = folders.get(id);
    const level = stronger(parent.level, own ?? 'no');
    found.set(id, { level, above: parent.level, source: own === level ? id : parent.source, grantBelow: false });
  }
  for (const id of [...index.ids].reverse()) {
    const parent = found.get(index.nodes.get(id)?.parent ?? -1);
    if (parent !== undefined && (folders.has(id) || found.get(id)?.grantBelow === true)) {
      parent.grantBelow = true;
    }
  }
  return found;
}

export function accessOf(access: ReadonlyMap<number, FolderAccess>, id: number): FolderAccess {
  return access.get(id) ?? NOTHING;
}

/** Whether a folder's own grant gives more than the folders above it already do. */
export function adds(own: Level | undefined, above: Access): boolean {
  return own !== undefined && RANK[own] > RANK[above];
}

/** The grants as they are stored: one that adds nothing to a grant above it is dropped. */
export function normalized(index: FolderIndex, grants: Grants): Grants {
  const access = accessMap(index, grants.folders);
  const kept = index.ids.flatMap((id): [number, Level][] => {
    const own = grants.folders.get(id);
    return own !== undefined && adds(own, accessOf(access, id).above) ? [[id, own]] : [];
  });
  return { folders: new Map(kept), databases: grants.databases };
}

export function sameGrants(index: FolderIndex, a: Grants, b: Grants): boolean {
  const left = normalized(index, a);
  const right = normalized(index, b);
  return (
    left.folders.size === right.folders.size &&
    [...left.folders].every(([id, level]) => right.folders.get(id) === level) &&
    left.databases.size === right.databases.size &&
    [...left.databases].every((id) => right.databases.has(id))
  );
}

export function roleInput(index: FolderIndex, name: string, grants: Grants): RoleInput {
  const kept = normalized(index, grants);
  return {
    name: name.trim(),
    folders: [...kept.folders].map(([folder_id, level]) => ({ folder_id, can_build: level === 'build' })),
    databases: [...kept.databases].map((project_id) => ({ project_id })),
  };
}
