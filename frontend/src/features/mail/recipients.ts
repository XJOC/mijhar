import type { User, UserPermissions } from '../../api/types';

/** Where a message's content comes from, as far as permissions go: its dashboard's folder (rbac.rs, run_check). */
export interface Reach {
  /** The card's folder and every folder above it. */
  path: readonly number[];
  folderName: string;
}

/** Whether a person may be chosen. `checking` waits for their permissions; `folder` means they may not open the folder. */
export type Eligibility = { ok: true } | { ok: false; reason: 'checking' | 'folder' };

/**
 * The server's rule, ahead of the save so the picker can say why a person is dimmed. The server asks again at
 * every send; this is only the explanation. An admin opens everything; a viewer needs a grant on the card's
 * folder or on one above it.
 */
export function eligibility(user: User, perms: UserPermissions | undefined, reach: Reach): Eligibility {
  if (user.role === 'admin') {
    return { ok: true };
  }
  if (perms === undefined) {
    return { ok: false, reason: 'checking' };
  }
  return perms.folders.some((grant) => reach.path.includes(grant.folder_id)) ? { ok: true } : { ok: false, reason: 'folder' };
}

/** The active people whose name or email holds the text, in the list's order, without those already chosen. */
export function matchUsers(users: readonly User[], text: string, chosen: readonly number[]): User[] {
  const needle = text.trim().toLowerCase();
  return users.filter(
    (user) => user.is_active && !chosen.includes(user.id) && (needle === '' || user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle)),
  );
}
