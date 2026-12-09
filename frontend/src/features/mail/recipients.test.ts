import { expect, test } from 'vitest';

import type { User, UserPermissions } from '../../api/types';
import { eligibility, matchUsers, type Reach } from './recipients';

const reach: Reach = { folderId: 5, folderName: 'المبيعات', homeProjectId: 1, projectIds: [1] };

function user(partial: Partial<User> & { id: number }): User {
  return { email: `u${String(partial.id)}@x.test`, name: `User ${String(partial.id)}`, role: 'viewer', is_active: true, is_linked: true, has_password: true, ...partial };
}

const NO_GRANTS: UserPermissions = { projects: [], folders: [] };
const project = (all: boolean, id = 1) => ({ user_id: 2, project_id: id, all_folders: all, can_browse_tables: false });

test('an admin may open everything and needs no grants', () => {
  expect(eligibility(user({ id: 1, role: 'admin' }), undefined, reach)).toEqual({ ok: true });
});

test('a viewer needs a grant on the project and either all its folders or the folder', () => {
  const viewer = user({ id: 2 });
  expect(eligibility(viewer, NO_GRANTS, reach).ok).toBe(false);
  expect(eligibility(viewer, { projects: [project(true)], folders: [] }, reach)).toEqual({ ok: true });
  expect(eligibility(viewer, { projects: [project(false)], folders: [] }, reach).ok).toBe(false);
  const folderGrant = { user_id: 2, folder_id: 5, project_id: 1 };
  expect(eligibility(viewer, { projects: [project(false)], folders: [folderGrant] }, reach)).toEqual({ ok: true });
  // A folder grant counts only next to a grant on its project.
  expect(eligibility(viewer, { projects: [], folders: [folderGrant] }, reach).ok).toBe(false);
});

test('a card that reads another project also needs a grant on that project', () => {
  const viewer = user({ id: 2 });
  const other: Reach = { ...reach, projectIds: [1, 2] };
  expect(eligibility(viewer, { projects: [project(true)], folders: [] }, other).ok).toBe(false);
  expect(eligibility(viewer, { projects: [project(true), project(false, 2)], folders: [] }, other)).toEqual({ ok: true });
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
