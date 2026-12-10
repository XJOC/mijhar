import type { User } from '../../api/types';

/** Where a message's content comes from, as far as permissions go: its dashboard's folder. */
export interface Reach {
  folderId: number;
  folderName: string;
}

/** Whether a person may be chosen. `folder` means they do not see it; the other two say the answer is not in yet. */
export type Eligibility = { ok: true } | { ok: false; reason: 'checking' | 'unchecked' | 'folder' };

/**
 * The server says who sees the folder, so the picker can say why a person is dimmed before the save.
 * `viewers` is undefined until it answers, and `failed` marks an answer that will not come by itself.
 */
export function eligibleAmong(viewers: readonly number[] | undefined, failed: boolean): (user: User) => Eligibility {
  if (viewers === undefined) {
    return () => ({ ok: false, reason: failed ? 'unchecked' : 'checking' });
  }
  const seeing = new Set(viewers);
  return (user) => (seeing.has(user.id) ? { ok: true } : { ok: false, reason: 'folder' });
}

/** The active people whose name or email holds the text, in the list's order, without those already chosen. */
export function matchUsers(users: readonly User[], text: string, chosen: readonly number[]): User[] {
  const needle = text.trim().toLowerCase();
  return users.filter(
    (user) => user.is_active && !chosen.includes(user.id) && (needle === '' || user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle)),
  );
}
