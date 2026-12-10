import type { NewUser, User, UserUpdate } from '../../../api/types';
import { isEmail, type FieldErrors } from '../validate';

/** The id a role <select> picked, checked instead of cast; null while none is picked. */
export function toRoleId(value: string): number | null {
  return /^\d+$/.test(value) ? Number(value) : null;
}

export interface NewUserForm {
  email: string;
  name: string;
  /** Null until one is picked: a new person is given no role they were not chosen for. */
  roleId: number | null;
}

export const EMPTY_NEW_USER: NewUserForm = { email: '', name: '', roleId: null };

export function validateNewUser(form: NewUserForm): FieldErrors<keyof NewUserForm> {
  const errors: FieldErrors<keyof NewUserForm> = {};
  const email = form.email.trim();
  if (email === '') {
    errors.email = 'form.required';
  } else if (!isEmail(email)) {
    errors.email = 'users.email_invalid';
  }
  if (form.roleId === null) {
    errors.roleId = 'form.required';
  }
  return errors;
}

/** The server stores emails in lowercase; sending them that way keeps the list as typed. Null with no role. */
export function toNewUser(form: NewUserForm): NewUser | null {
  return form.roleId === null ? null : { email: form.email.trim().toLowerCase(), name: form.name.trim(), role_id: form.roleId };
}

/** PUT replaces every field, so a change to one carries the current value of the other. */
export function userUpdate(user: User, change: Partial<UserUpdate>): UserUpdate {
  return { role_id: change.role_id ?? user.role_id, is_active: change.is_active ?? user.is_active };
}
