import type { WrittenRole } from '../../../api/types';
import { pathTo, type FolderIndex } from '../roles/folderIndex';
import { grantsOf, type Level } from '../roles/grants';

export interface FolderRole {
  role: WrittenRole;
  level: Level;
  /** The folder whose grant gives the level, itself or one above it; null for the admin role, which needs none. */
  source: number | null;
}

/** A grant holds for everything under its folder: the strongest on the way down, from the nearest folder giving it. */
function roleOn(role: WrittenRole, path: readonly number[]): FolderRole | null {
  if (role.is_admin) {
    return { role, level: 'build', source: null };
  }
  const { folders } = grantsOf(role);
  // The folder itself first, then upwards.
  const upwards = [...path].reverse();
  const level: Level = upwards.some((id) => folders.get(id) === 'build') ? 'build' : 'view';
  const source = upwards.find((id) => folders.get(id) === level);
  return source === undefined ? null : { role, level, source };
}

const rank = ({ role, level }: FolderRole): number => (role.is_admin ? 0 : level === 'build' ? 1 : 2);

/**
 * The roles that see a folder, as the server decides it (rbac.rs): the admin role first, then those that build in
 * it, then those that view it, each group in the order the server lists them.
 */
export function rolesOfFolder(index: FolderIndex, roles: readonly WrittenRole[], folder: number): FolderRole[] {
  const path = pathTo(index, folder).map((node) => node.id);
  return roles.flatMap((role) => roleOn(role, path) ?? []).sort((a, b) => rank(a) - rank(b));
}
