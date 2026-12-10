import type { SelectHTMLAttributes, Ref } from 'react';

import type { WrittenRole } from '../../../api/types';
import { inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { roleLabel } from '../roles/roleName';
import { toRoleId } from './userInput';

interface RoleSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange' | 'className'> {
  /** The picked role; null before one is. */
  value: number | null;
  roles: readonly WrittenRole[];
  onChange: (roleId: number) => void;
  ref?: Ref<HTMLSelectElement>;
}

function Options({ label, roles }: { label: string; roles: readonly WrittenRole[] }) {
  if (roles.length === 0) {
    return null;
  }
  return (
    <optgroup label={label}>
      {roles.map((role) => (
        <option key={role.id} value={role.id}>
          {roleLabel(role)}
        </option>
      ))}
    </optgroup>
  );
}

/** The admin role, then the written ones. */
export function RoleSelect({ value, roles, onChange, ...props }: RoleSelectProps) {
  return (
    <select
      {...props}
      value={value ?? ''}
      onChange={(event) => {
        const picked = toRoleId(event.target.value);
        if (picked !== null) {
          onChange(picked);
        }
      }}
      className={inputClass}
    >
      {value === null && (
        <option value="" disabled>
          {t('users.choose_role')}
        </option>
      )}
      <Options label={t('roles.ready_group')} roles={roles.filter((role) => role.is_admin)} />
      <Options label={t('roles.mine')} roles={roles.filter((role) => !role.is_admin)} />
      {/* A role the list does not hold must not read as another one. */}
      {value !== null && !roles.some((role) => role.id === value) && (
        <option value={value} disabled>
          {t('users.role_written')}
        </option>
      )}
    </select>
  );
}
