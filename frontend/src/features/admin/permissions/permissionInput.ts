import type { ProjectGrant, ProjectGrantUpdate, UserPermissions } from '../../../api/types';

/** A first grant opens nothing: the admin then picks folders or "all folders" on purpose. */
export function newProjectGrant(userId: number, projectId: number): ProjectGrant {
  return { user_id: userId, project_id: projectId, all_folders: false, can_browse_tables: false };
}

/** PUT replaces both switches, so a change to one carries the current value of the other. */
export function grantUpdate(grant: ProjectGrant, change: Partial<ProjectGrantUpdate>): ProjectGrantUpdate {
  return {
    all_folders: change.all_folders ?? grant.all_folders,
    can_browse_tables: change.can_browse_tables ?? grant.can_browse_tables,
  };
}

export function grantFor(permissions: UserPermissions, projectId: number): ProjectGrant | undefined {
  return permissions.projects.find((grant) => grant.project_id === projectId);
}

/** The folders of one project the user holds a permission on. */
export function grantedFolderIds(permissions: UserPermissions, projectId: number): Set<number> {
  return new Set(
    permissions.folders.filter((grant) => grant.project_id === projectId).map((grant) => grant.folder_id),
  );
}

/** The user picked in the address (?user=3), if it names a whole number. */
export function parseUserParam(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) {
    return null;
  }
  return Number(value);
}
