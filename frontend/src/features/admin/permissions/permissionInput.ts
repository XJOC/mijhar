import type { UserPermissions } from '../../../api/types';
import type { Grants } from '../roles/grants';

export function grantedFolderIds(permissions: UserPermissions): Set<number> {
  return new Set(permissions.folders.map((grant) => grant.folder_id));
}

export function grantedDatabaseIds(permissions: UserPermissions): Set<number> {
  return new Set(permissions.databases.map((grant) => grant.project_id));
}

/** What was added for the person alone; an addition is always for viewing. */
export function extrasOf(permissions: UserPermissions): Grants {
  return {
    folders: new Map([...grantedFolderIds(permissions)].map((id) => [id, 'view'])),
    databases: grantedDatabaseIds(permissions),
  };
}

/** The user picked in the address (?user=3), if it names a whole number. */
export function parseUserParam(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) {
    return null;
  }
  return Number(value);
}
