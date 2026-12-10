import type { WrittenRole } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { RESERVED_ROLE_NAMES } from '../../../i18n/reservedRoleNames';

/** The server's limit, counted in characters as it counts them. */
export const MAX_ROLE_NAME = 60;

/** The admin role is named in the reader's language; every other as it was written. */
export function roleLabel(role: Pick<WrittenRole, 'name' | 'is_admin'>): string {
  return role.is_admin ? t('role.admin') : role.name;
}

/** What is wrong with a typed name; an empty one is not an error yet, it just cannot be saved. */
export function nameError(name: string, others: readonly string[]): MessageKey | null {
  const typed = name.trim();
  if (typed === '') {
    return null;
  }
  if ([...typed].length > MAX_ROLE_NAME) {
    return 'roles.name_long';
  }
  const lower = typed.toLowerCase();
  return [...RESERVED_ROLE_NAMES, ...others].some((other) => other.toLowerCase() === lower) ? 'roles.name_taken' : null;
}
