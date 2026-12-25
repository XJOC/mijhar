import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { User } from '../../../api/types';
import { IconButton } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';

const ROW = 'relative grid grid-cols-[minmax(0,1fr)_220px_76px] items-center gap-4 border-b border-grid px-4 py-2.75 last:border-b-0 max-phone:grid-cols-[minmax(0,1fr)_auto] max-phone:gap-x-2.5 max-phone:gap-y-1 max-phone:px-3 max-[320px]:grid-cols-1';

const firstNames = (holders: readonly User[]) => holders.map((user) => (user.name === '' ? user.email : (user.name.split(' ')[0] ?? user.name))).join(t('roles.name_separator'));

function Holders({ holders }: { holders: readonly User[] }) {
  return (
    <div className="min-w-0 text-label text-muted max-phone:col-start-1">
      <b className="block font-medium text-ink-2">{plural('roles.people', holders.length, String(holders.length))}</b>
      {holders.length > 0 && <span className="block">{firstNames(holders)}</span>}
    </div>
  );
}

interface RowProps {
  name: string;
  gives: string;
  holders: readonly User[];
  sharing: ReactNode;
}

export function RoleListRow({ id, name, gives, holders, sharing, deleting, onDelete }: RowProps & { id: number; deleting: boolean; onDelete: () => void }) {
  const to = `/settings/people/roles/${String(id)}`;
  return (
    <div className={`${ROW} hover:bg-panel-2 has-[[data-row-link]:focus-visible]:outline-2 has-[[data-row-link]:focus-visible]:-outline-offset-2 has-[[data-row-link]:focus-visible]:outline-accent`}>
      <div className="min-w-0">
        <Link to={to} data-row-link className="text-body font-semibold text-ink no-underline outline-none after:absolute after:inset-0">
          {name}
        </Link>
        <p className="mt-px text-label text-ink-2 text-pretty">{gives}</p>
        {sharing}
      </div>
      <Holders holders={holders} />
      <div className="relative z-1 flex justify-end gap-0.5 min-[320px]:max-phone:col-start-2 min-[320px]:max-phone:row-span-2 min-[320px]:max-phone:row-start-1 min-[320px]:max-phone:flex-col min-[320px]:max-phone:justify-center">
        <Link to={to} aria-label={fill(t('roles.edit'), { name })} title={t('action.edit')} className="grid size-control place-items-center rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-nav-hover hover:text-ink max-phone:size-11">
          <Icon name="build" />
        </Link>
        <IconButton label={fill(t('roles.delete'), { name })} aria-expanded={deleting} data-delete-role={id} className="max-phone:size-11" onClick={onDelete}>
          <Icon name="trash" />
        </IconButton>
      </div>
    </div>
  );
}

/** The admin role: ready-made, locked, with who holds it. */
export function ReadyRow({ name, gives, holders, sharing }: RowProps) {
  return (
    <div className={ROW}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-body font-semibold">
          {name}
          <Icon name="lock" size={16} className="text-muted" />
        </p>
        <p className="mt-px text-label text-ink-2 text-pretty">{gives}</p>
        {sharing}
      </div>
      <Holders holders={holders} />
    </div>
  );
}
