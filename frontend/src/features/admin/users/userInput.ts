import type { MessageKey } from '../../../i18n';
import type { NewUser, Role, User, UserUpdate } from '../../../api/types';
import { isEmail, type FieldErrors } from '../validate';

export const ROLE_LABELS: Record<Role, MessageKey> = {
  admin: 'role.admin',
  viewer: 'role.viewer',
};

export const ROLES: readonly Role[] = ['viewer', 'admin'];

/** What a role select holds: a ready-made role, or a written role's id. */
export type RoleChoice = Role | number;

export function choiceOf(user: Pick<User, 'role' | 'role_id'>): RoleChoice {
  return user.role_id ?? user.role;
}

/** The two fields a choice is stored as: the holder of a written role is a viewer with its id. */
export function roleFields(choice: RoleChoice): Pick<NewUser, 'role' | 'role_id'> {
  return typeof choice === 'number' ? { role: 'viewer', role_id: choice } : { role: choice, role_id: null };
}

/** The choice a <select> picked, checked against the list instead of cast. */
export function toChoice(value: string): RoleChoice | undefined {
  return /^\d+$/.test(value) ? Number(value) : ROLES.find((role) => role === value);
}

export interface NewUserForm {
  email: string;
  name: string;
  role: RoleChoice;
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
  return { email: form.email.trim().toLowerCase(), name: form.name.trim(), ...roleFields(form.role) };
}

/** PUT replaces every field, so a change to one carries the current value of the others. */
export function userUpdate(user: User, change: Partial<UserUpdate>): UserUpdate {
  const role = change.role ?? user.role;
  const kept = change.role_id === undefined ? user.role_id : change.role_id;
  // An admin holds no written role.
  return { role, role_id: role === 'admin' ? null : kept, is_active: change.is_active ?? user.is_active };
}
