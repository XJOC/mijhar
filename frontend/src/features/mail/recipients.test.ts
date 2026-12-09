import { expect, test } from 'vitest';

import type { User, UserPermissions } from '../../api/types';
import { eligibility, matchUsers, type Reach } from './recipients';

// Folder 5 in folder 3 in project 1.
const reach: Reach = { path: [1, 3, 5], folderName: 'المبيعات' };

function user(partial: Partial<User> & { id: number }): User {
  return { email: `u${String(partial.id)}@x.test`, name: `User ${String(partial.id)}`, role: 'viewer', is_active: true, is_linked: true, has_password: true, ...partial };
}

const NO_GRANTS: UserPermissions = { folders: [], databases: [] };
const granted = (...folders: number[]): UserPermissions => ({ ...NO_GRANTS, folders: folders.map((folder_id) => ({ user_id: 2, folder_id })) });

test('an admin may open everything and needs no grants', () => {
  expect(eligibility(user({ id: 1, role: 'admin' }), undefined, reach)).toEqual({ ok: true });
});

test('a viewer needs a grant on the folder or one above it', () => {
  const viewer = user({ id: 2 });
  for (const folder of [1, 3, 5]) {
    expect(eligibility(viewer, granted(folder), reach)).toEqual({ ok: true });
  }
  expect(eligibility(viewer, granted(7), reach).ok).toBe(false);
  // A database grant opens no folder.
  expect(eligibility(viewer, { folders: [], databases: [{ user_id: 2, project_id: 1 }] }, reach).ok).toBe(false);
});

test('permissions that have not arrived leave a viewer pending, not refused', () => {
  expect(eligibility(user({ id: 2 }), undefined, reach)).toEqual({ ok: false, reason: 'checking' });
});

test('a refusal names the folder', () => {
  expect(eligibility(user({ id: 2 }), NO_GRANTS, reach)).toEqual({ ok: false, reason: 'folder' });
});

test('matching finds a name or an email part, ignores case, and leaves out the chosen and the deactivated', () => {
  const users = [user({ id: 1, name: 'Badr Alomari', email: 'badr@x.test' }), user({ id: 2, name: 'Noura', email: 'noura@x.test' }), user({ id: 3, name: 'Sara', email: 'sara@y.test' })];
  expect(matchUsers(users, 'BADR', []).map((u) => u.id)).toEqual([1]);
  expect(matchUsers(users, 'x.test', []).map((u) => u.id)).toEqual([1, 2]);
  expect(matchUsers(users, 'x.test', [1]).map((u) => u.id)).toEqual([2]);
  expect(matchUsers(users, '  ', [3]).map((u) => u.id)).toEqual([1, 2]);
  expect(matchUsers([...users, user({ id: 4, is_active: false })], '', []).map((u) => u.id)).toEqual([1, 2, 3]);
});
