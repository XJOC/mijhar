import type { User, UserPermissions } from '../../api/types';

/** Where a message's content comes from, as far as permissions go: its dashboard's folder and its cards' projects (rbac.rs, can_run_widget). */
export interface Reach {
  folderId: number;
  folderName: string;
  /** The project of the dashboard's folder. */
  homeProjectId: number;
  /** The projects its cards read from: one for an alert, one or more for a report. */
  projectIds: readonly number[];
}

/** Whether a person may be chosen. `checking` waits for their permissions; `folder` means they may not open the folder. */
export type Eligibility = { ok: true } | { ok: false; reason: 'checking' | 'folder' };

function grantOn(perms: UserPermissions, projectId: number) {
  return perms.projects.find((grant) => grant.project_id === projectId);
}

/**
 * The server's rule, ahead of the save so the picker can say why a person is dimmed. The server asks again at
 * every send; this is only the explanation. An admin opens everything; a viewer needs a grant on the project
 * with all its folders or this one, and a grant on each card's own project when it differs.
 */
export function eligibility(user: User, perms: UserPermissions | undefined, reach: Reach): Eligibility {
  if (user.role === 'admin') {
    return { ok: true };
  }
  if (perms === undefined) {
    return { ok: false, reason: 'checking' };
  }
  const grant = grantOn(perms, reach.homeProjectId);
  const opensFolder =
    grant !== undefined && (grant.all_folders || perms.folders.some((item) => item.folder_id === reach.folderId && item.project_id === reach.homeProjectId));
  const opensProjects = reach.projectIds.every((id) => id === reach.homeProjectId || grantOn(perms, id) !== undefined);
  return opensFolder && opensProjects ? { ok: true } : { ok: false, reason: 'folder' };
}

/** The active people whose name or email holds the text, in the list's order, without those already chosen. */
export function matchUsers(users: readonly User[], text: string, chosen: readonly number[]): User[] {
  const needle = text.trim().toLowerCase();
  return users.filter(
    (user) => user.is_active && !chosen.includes(user.id) && (needle === '' || user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle)),
  );
}
