import type { MessageKey } from '../../../i18n';
import type { NewUser, Role, User, UserUpdate } from '../../../api/types';
import { isEmail, type FieldErrors } from '../validate';

export const ROLE_LABELS: Record<Role, MessageKey> = {
  admin: 'role.admin',
  viewer: 'role.viewer',
};

export const ROLES: readonly Role[] = ['viewer', 'admin'];

export interface NewUserForm {
  email: string;
  name: string;
  role: Role;
}

export const EMPTY_NEW_USER: NewUserForm = { email: '', name: '', role: 'viewer' };

export function validateNewUser(form: NewUserForm): FieldErrors<keyof NewUserForm> {
  const email = form.email.trim();
  if (email === '') {
    return { email: 'form.required' };
  }
  return isEmail(email) ? {} : { email: 'users.email_invalid' };
}

/** The server stores emails in lowercase; sending them that way keeps the list as typed. */
export function toNewUser(form: NewUserForm): NewUser {
  return { email: form.email.trim().toLowerCase(), name: form.name.trim(), role: form.role, role_id: null };
}

/** PUT replaces every field, so a change to one carries the current value of the others. */
export function userUpdate(user: User, change: Partial<UserUpdate>): UserUpdate {
  const role = change.role ?? user.role;
  // An admin holds no written role.
  const role_id = role === 'admin' ? null : (user.role_id ?? null);
  return { role, role_id, is_active: change.is_active ?? user.is_active };
}

/** The role a <select> picked, checked against the list instead of cast. */
export function toRole(value: string): Role | undefined {
  return ROLES.find((role) => role === value);
}
