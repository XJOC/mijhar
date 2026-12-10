import { describe, expect, it } from 'vitest';

import type { User } from '../../../api/types';
import { EMPTY_NEW_USER, toNewUser, userUpdate, validateNewUser } from './userInput';

describe('validateNewUser', () => {
  it('requires an email', () => {
    expect(validateNewUser({ ...EMPTY_NEW_USER, email: '  ' })).toEqual({ email: 'form.required' });
  });

  it('rejects an address without two parts around @', () => {
    expect(validateNewUser({ ...EMPTY_NEW_USER, email: 'omar.example.com' })).toEqual({
      email: 'users.email_invalid',
    });
  });

  it('accepts surrounding spaces and an empty name', () => {
    expect(validateNewUser({ ...EMPTY_NEW_USER, email: ' a@x.com ' })).toEqual({});
  });
});

describe('toNewUser', () => {
  it('trims both fields and lowercases the email', () => {
    expect(toNewUser({ email: ' Omar@X.com ', name: ' عمر ', role: 'admin' })).toEqual({
      email: 'omar@x.com',
      name: 'عمر',
      role: 'admin',
      role_id: null,
    });
  });
});

describe('userUpdate', () => {
  const user: User = { id: 2, email: 'a@x.com', name: '', role: 'viewer', role_id: null, is_active: true, is_linked: false, has_password: false };

  it('keeps the field that did not change', () => {
    expect(userUpdate(user, { role: 'admin' })).toEqual({ role: 'admin', role_id: null, is_active: true });
    expect(userUpdate(user, { is_active: false })).toEqual({ role: 'viewer', role_id: null, is_active: false });
  });

  // The server writes the role it is sent, and refuses one on an admin.
  it('keeps the written role, and drops it when the user is made an admin', () => {
    const holder: User = { ...user, role_id: 4 };
    expect(userUpdate(holder, { is_active: false })).toEqual({ role: 'viewer', role_id: 4, is_active: false });
    expect(userUpdate(holder, { role: 'admin' })).toEqual({ role: 'admin', role_id: null, is_active: true });
  });
});
