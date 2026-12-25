import { Link } from 'react-router';

import type { User, WrittenRole } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { RowNote } from '../RowNote';
import { roleLabel } from './roleName';

const ROW =
  'relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-5 py-3 transition-colors duration-150 ease-standard hover:bg-panel-2 has-[[data-row-link]:focus-visible]:outline-2 has-[[data-row-link]:focus-visible]:-outline-offset-2 has-[[data-row-link]:focus-visible]:outline-accent phone:grid-cols-[minmax(0,3fr)_minmax(0,1fr)_auto] phone:gap-x-6 max-phone:px-4';

const firstNames = (holders: readonly User[]) => holders.map((user) => (user.name === '' ? user.email : (user.name.split(' ')[0] ?? user.name))).join(t('roles.name_separator'));

/** One role: its name, which leads to its page from anywhere on the row, what it gives in a sentence, and who holds it. */
export function RoleListRow({ role, gives, holders }: { role: WrittenRole; gives: string; holders: readonly User[] }) {
  return (
    <li className={ROW}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body font-semibold">
          <Link to={`/settings/people/roles/${String(role.id)}`} data-row-link className="text-ink no-underline outline-none after:absolute after:inset-0">
            {roleLabel(role)}
          </Link>
          {role.is_admin && <RowNote>{t('roles.ready_note')}</RowNote>}
        </p>
        <p className="mt-px text-label text-muted text-pretty">{gives}</p>
      </div>
      {/* On a phone the count and the names are one line under the sentence. */}
      <p className="line-clamp-2 min-w-0 text-label text-muted max-phone:col-start-1">
        <span className="font-medium text-ink-2 phone:block phone:text-control">{plural('roles.people', holders.length, String(holders.length))}</span>
        {holders.length > 0 && <span className="phone:hidden"> · </span>}
        {firstNames(holders)}
      </p>
      <Icon name="chevronForward" size={16} className="text-muted max-phone:col-start-2 max-phone:row-start-1 rtl:rotate-180" />
    </li>
  );
}
