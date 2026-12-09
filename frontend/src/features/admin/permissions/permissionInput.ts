import type { UserPermissions } from '../../../api/types';

export function grantedFolderIds(permissions: UserPermissions): Set<number> {
  return new Set(permissions.folders.map((grant) => grant.folder_id));
}

export function grantedDatabaseIds(permissions: UserPermissions): Set<number> {
  return new Set(permissions.databases.map((grant) => grant.project_id));
}

/** The user picked in the address (?user=3), if it names a whole number. */
export function parseUserParam(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) {
    return null;
  }
  return Number(value);
}
