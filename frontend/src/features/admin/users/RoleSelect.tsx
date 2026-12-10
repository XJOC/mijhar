import type { SelectHTMLAttributes, Ref } from 'react';

import type { WrittenRole } from '../../../api/types';
import { inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { ROLE_LABELS, ROLES, toChoice, type RoleChoice } from './userInput';

interface RoleSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange' | 'className'> {
  value: RoleChoice;
  /** The written roles; empty when there are none or they did not load. */
  roles: readonly WrittenRole[];
  onChange: (choice: RoleChoice) => void;
  ref?: Ref<HTMLSelectElement>;
}

/** The ready-made roles, then the written ones. */
export function RoleSelect({ value, roles, onChange, ...props }: RoleSelectProps) {
  return (
    <select
      {...props}
      value={String(value)}
      onChange={(event) => {
        const picked = toChoice(event.target.value);
        if (picked !== undefined) {
          onChange(picked);
        }
      }}
      className={inputClass}
    >
      <optgroup label={t('roles.ready_group')}>
        {ROLES.map((role) => (
          <option key={role} value={role}>
            {t(ROLE_LABELS[role])}
          </option>
        ))}
      </optgroup>
      {roles.length > 0 && (
        <optgroup label={t('roles.mine')}>
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </optgroup>
      )}
      {/* A role the list does not hold must not read as another one. */}
      {typeof value === 'number' && !roles.some((role) => role.id === value) && (
        <option value={value} disabled>
          {t('users.role_written')}
        </option>
      )}
    </select>
  );
}
