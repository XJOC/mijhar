import { describe, expect, it } from 'vitest';

import type { User } from '../../../api/types';
import { EMPTY_NEW_USER, toNewUser, toRoleId, userUpdate, validateNewUser } from './userInput';

describe('validateNewUser', () => {
  it('requires an email and a role, which is never picked for the admin', () => {
    expect(validateNewUser({ ...EMPTY_NEW_USER, email: '  ' })).toEqual({ email: 'form.required', roleId: 'form.required' });
  });

  it('rejects an address without two parts around @', () => {
    expect(validateNewUser({ email: 'omar.example.com', name: '', roleId: 2 })).toEqual({ email: 'users.email_invalid' });
  });

  it('accepts surrounding spaces and an empty name', () => {
    expect(validateNewUser({ email: ' a@x.com ', name: '', roleId: 2 })).toEqual({});
  });
});

describe('toNewUser', () => {
  it('sends the one role, trimmed fields and a lowercase email', () => {
    expect(toNewUser({ email: ' Omar@X.com ', name: ' عمر ', roleId: 1 })).toEqual({ email: 'omar@x.com', name: 'عمر', role_id: 1 });
  });

  it('is nothing while no role is picked', () => {
    expect(toNewUser({ email: 'a@x.com', name: '', roleId: null })).toBeNull();
  });
});

describe('userUpdate', () => {
  const user: User = { id: 2, email: 'a@x.com', name: '', role: 'viewer', role_id: 4, is_active: true, is_linked: false, has_password: false, joined_by_sign_in: false };

  it('keeps what did not change, and never sends the old role word', () => {
    expect(userUpdate(user, { role_id: 5 })).toEqual({ role_id: 5, is_active: true });
    expect(userUpdate(user, { is_active: false })).toEqual({ role_id: 4, is_active: false });
  });
});

describe('what a role select holds', () => {
  it('reads the picked id, and nothing else', () => {
    expect(toRoleId('12')).toBe(12);
    expect(toRoleId('')).toBeNull();
    expect(toRoleId('admin')).toBeNull();
  });
});
