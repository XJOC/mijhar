import { useId, type ReactNode } from 'react';

import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import type { Decision, FieldState, Role } from './api';
import { columnCount, missing } from './decisions';

/** What a role sees of the database, or will, in a few words. */
function grantWords(value: Role | Decision): string {
  if (value.mode === 'none') return t('fieldRoles.none');
  if (value.mode === 'all') return t(value.builder_only === false ? 'fieldRoles.withSql' : 'fieldRoles.builder');
  const count = columnCount(value.tables);
  return count > 0 ? `${t('fieldRoles.selected')} (${String(count)})` : t('fieldRoles.selected');
}

const LEFT = { choice: 'fieldRoles.left_choice', future: 'fieldRoles.left_future', columns: 'fieldRoles.left_columns' } as const;

const HEAD =
  'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-5 py-3 text-start transition-colors duration-150 ease-standard hover:bg-panel-2 focus-visible:-outline-offset-2 phone:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] max-phone:px-4';

interface RoleRowProps {
  state: FieldState;
  role: Role;
  decision: Decision | undefined;
  open: boolean;
  onToggle: () => void;
  /** Its three choices, while the row is open. */
  children: ReactNode;
}

/** One role on one line: who holds it, what it sees now and what is chosen for it. A press opens its choices under it. */
export function RoleRow({ state, role, decision, open, onToggle, children }: RoleRowProps) {
  const panel = useId();
  const left = missing(state, role, decision);
  const next = left !== null ? t(LEFT[left]) : decision && `${t('fieldRoles.after')} ${grantWords(decision)}`;
  return (
    <li>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle} className={HEAD}>
          <span className="min-w-0">
            <bdi className="block text-body font-semibold wrap-anywhere">{role.name}</bdi>
            <span className="block text-label font-normal text-muted">{plural('roles.people', role.users, String(role.users))}</span>
          </span>
          {/* Open, the choices under it say the same. */}
          <span className={`min-w-0 max-phone:col-start-1 max-phone:row-start-2 ${open ? 'max-phone:hidden phone:invisible' : ''}`}>
            <span className="block text-control font-medium max-phone:text-label max-phone:font-normal max-phone:text-ink-2">
              {state === 'suspended' && `${t('fieldRoles.saved')} `}
              {grantWords(role)}
            </span>
            {next !== undefined && <span className="block text-label font-medium text-accent-text">{next}</span>}
          </span>
          <Icon name="chevronDown" size={16} className={`text-muted transition-transform duration-200 ease-standard max-phone:col-start-2 max-phone:row-start-1 ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div id={panel} hidden={!open}>
        {open && children}
      </div>
    </li>
  );
}
