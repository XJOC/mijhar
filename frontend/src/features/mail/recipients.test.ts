import { describe, expect, test } from 'vitest';

import type { User } from '../../api/types';
import { eligibleAmong, matchUsers } from './recipients';

function user(partial: Partial<User> & { id: number }): User {
  return { email: `u${String(partial.id)}@x.test`, name: `User ${String(partial.id)}`, role: 'viewer', role_id: 2, is_active: true, is_linked: true, has_password: true, joined_by_sign_in: false, ...partial };
}

describe('eligibleAmong', () => {
  test('follows the list the server gave, whatever the person role is', () => {
    const eligibility = eligibleAmong([1, 3], false);
    expect(eligibility(user({ id: 1, role: 'admin' }))).toEqual({ ok: true });
    expect(eligibility(user({ id: 3 }))).toEqual({ ok: true });
    expect(eligibility(user({ id: 2 }))).toEqual({ ok: false, reason: 'folder' });
  });

  test('chooses no one before the answer, and says when it will not come', () => {
    expect(eligibleAmong(undefined, false)(user({ id: 2 }))).toEqual({ ok: false, reason: 'checking' });
    expect(eligibleAmong(undefined, true)(user({ id: 2 }))).toEqual({ ok: false, reason: 'unchecked' });
  });
});

test('matching finds a name or an email part, ignores case, and leaves out the chosen and the deactivated', () => {
  const users = [user({ id: 1, name: 'Badr Alomari', email: 'badr@x.test' }), user({ id: 2, name: 'Noura', email: 'noura@x.test' }), user({ id: 3, name: 'Sara', email: 'sara@y.test' })];
  expect(matchUsers(users, 'BADR', []).map((u) => u.id)).toEqual([1]);
  expect(matchUsers(users, 'x.test', []).map((u) => u.id)).toEqual([1, 2]);
  expect(matchUsers(users, 'x.test', [1]).map((u) => u.id)).toEqual([2]);
  expect(matchUsers(users, '  ', [3]).map((u) => u.id)).toEqual([1, 2]);
  expect(matchUsers([...users, user({ id: 4, is_active: false })], '', []).map((u) => u.id)).toEqual([1, 2, 3]);
});
