import { memo, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { User, WorkspaceDatabase } from '../../../api/types';
import { Icon, type IconName } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { engineLabel } from '../../workspace/data/dataModel';
import { BrowseSwitch } from './BrowseSwitch';
import { PersonMark } from './PersonMark';

/** The people named beside the tree; the rest are counted, and the People page has them all. */
const HOLDERS_SHOWN = 6;

function Section({ title, count, children }: { title: string; count?: string; children: ReactNode }) {
  return (
    <section className="bg-panel px-3.5 pt-3 pb-3.5">
      <h2 className="flex items-baseline justify-between gap-2 text-control font-semibold">
        {title}
        {count !== undefined && <span className="font-mono text-mono-small font-normal text-muted">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

export function DatabaseName({ database }: { database: WorkspaceDatabase }) {
  return (
    <span className="min-w-0 text-control leading-snug">
      {database.name}
      <small className="block text-label-small text-muted">
        {engineLabel(database.kind)}
        {!database.is_active && ` · ${t('projects.inactive')}`}
      </small>
    </span>
  );
}

interface DatabasesProps {
  databases: readonly WorkspaceDatabase[];
  browsed: ReadonlySet<number>;
  /** Builds somewhere and browses nothing, so no card can be made. */
  blind: boolean;
  onToggle: (id: number) => void;
}

function Databases({ databases, browsed, blind, onToggle }: DatabasesProps) {
  const on = databases.filter((database) => browsed.has(database.id)).length;
  return (
    <Section title={t('permissions.can_browse_tables')} count={`${String(on)}/${String(databases.length)}`}>
      <p className="mt-2 text-label text-muted text-pretty">{databases.length === 0 ? t('roles.no_databases') : t('roles.db_hint')}</p>
      <ul>
        {databases.map((database) => (
          <li key={database.id} className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5">
            <DatabaseName database={database} />
            <BrowseSwitch name={database.name} on={browsed.has(database.id)} onToggle={() => onToggle(database.id)} />
          </li>
        ))}
      </ul>
      {blind && (
        <p role="status" className="mt-2.5 flex items-start gap-2 rounded-md border border-warn-line bg-warn-wash px-2.5 py-2 text-label text-pretty">
          <Icon name="warn" size={14} className="mt-0.75 text-warn" />
          <span>{t('roles.db_warning')}</span>
        </p>
      )}
    </Section>
  );
}

function Holders({ holders }: { holders: readonly User[] }) {
  const more = holders.length - HOLDERS_SHOWN;
  return (
    <Section title={t('roles.holders')} count={String(holders.length)}>
      {holders.length === 0 ? (
        <p className="mt-2 text-label text-muted text-pretty">{t('roles.holders_none')}</p>
      ) : (
        <ul>
          {holders.slice(0, HOLDERS_SHOWN).map((user) => (
            <li key={user.id} className="mt-2 flex items-center gap-2 text-control">
              <PersonMark name={user.name} email={user.email} />
              <Link to={`/settings/permissions?user=${String(user.id)}`} className="min-w-0 truncate text-accent-text max-phone:py-2">
                {user.name === '' ? user.email : user.name}
              </Link>
              {!user.is_active && <span className="ms-auto rounded-sm border border-seam-strong px-1.5 text-label-small text-muted">{t('users.inactive')}</span>}
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className="mt-2 text-label text-muted">{plural('roles.holders_more', more, String(more))}</p>}
    </Section>
  );
}

const CAN: readonly [IconName, 'roles.can_dashboards' | 'roles.can_cards' | 'roles.cannot_sql' | 'roles.cannot_locked', string][] = [
  ['check', 'roles.can_dashboards', 'text-accent-text'],
  ['check', 'roles.can_cards', 'text-accent-text'],
  ['close', 'roles.cannot_sql', 'text-muted'],
  ['lock', 'roles.cannot_locked', 'text-muted'],
];

function WhatBuildingAllows() {
  return (
    <Section title={t('roles.builder_title')}>
      <ul>
        {CAN.map(([icon, key, tone]) => (
          <li key={key} className="mt-2 flex items-start gap-2 text-label leading-snug text-ink-2">
            <Icon name={icon} size={14} className={`mt-0.5 ${tone}`} />
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Beside the tree, never inside it: the databases, the holders, and what building does and does not allow. */
export const SideColumn = memo(function SideColumn({ holders, ...databases }: DatabasesProps & { holders: readonly User[] }) {
  return (
    <aside aria-label={t('roles.side_label')} className="grid gap-px overflow-hidden rounded-md border border-seam bg-seam max-sheet:grid-cols-2 max-phone:grid-cols-1">
      <Databases {...databases} />
      <Holders holders={holders} />
      <WhatBuildingAllows />
    </aside>
  );
});
