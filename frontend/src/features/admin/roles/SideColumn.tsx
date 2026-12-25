import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { User, WorkspaceDatabase } from '../../../api/types';
import { Icon, type IconName } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { Segmented } from '../../editor/Segmented';
import { engineLabel } from '../../workspace/data/dataModel';
import type { DatabaseLevel, Grants } from './grants';
import { PersonMark } from './PersonMark';
import { isProtected, ProtectedDatabase } from './ProtectedDatabase';
import type { RoleDatabaseView } from './useRoleData';

/** The people named at first; the rest are counted, and named once asked for. */
const HOLDERS_SHOWN = 6;

function Section({ title, count, children }: { title: string; count?: string; children: ReactNode }) {
  return (
    <section className="bg-panel px-3.5 pt-3 pb-3.5 max-sheet:odd:last:col-span-full">
      <h2 className="flex items-baseline justify-between gap-2 text-control font-semibold">
        {title}
        {count !== undefined && <span className="font-figure text-figure-small font-normal text-muted">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

export function DatabaseName({ database }: { database: WorkspaceDatabase }) {
  return (
    <span className="min-w-0 text-control leading-snug [overflow-wrap:anywhere]">
      {database.name}
      <small className="block text-label-small text-muted">
        {engineLabel(database.kind)}
        {!database.is_active && ` · ${t('projects.inactive')}`}
      </small>
    </span>
  );
}

interface DatabasesProps {
  databases: readonly RoleDatabaseView[];
  grants: Grants;
  /** Builds somewhere and uses nothing, so no query card can be made. */
  blind: boolean;
  onChange: (id: number, level: DatabaseLevel) => void;
}

const USE = ['no', 'builder', 'sql'] as const;
const USE_LABEL = { no: 'roles.use_none', builder: 'roles.use_builder', sql: 'roles.use_it' } as const;

function Databases({ databases, grants, blind, onChange }: DatabasesProps) {
  const { databases: used, builderOnly } = grants;
  const on = databases.filter((database) => used.has(database.id)).length;
  // A source that is already limited by table and column has its own way there, on its line.
  const open = databases.filter((database) => database.kind === 'mysql' && !isProtected(database, grants));
  return (
    <Section title={t('roles.databases')} count={`${String(on)}/${String(databases.length)}`}>
      {databases.length === 0 && <p className="mt-2 text-label text-muted">{t('roles.no_databases')}</p>}
      {databases.some((db) => !isProtected(db, grants)) && <p className="mt-2 text-label text-muted text-pretty">{t('roles.db_hint')}</p>}
      <ul>
        {databases.map((database) => (
          <li key={database.id} className="mt-2 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 max-phone:[&_button]:min-h-11 max-phone:[&_button]:min-w-11 max-phone:[&_[role=group]]:flex-wrap">
            <DatabaseName database={database} />
            {isProtected(database, grants) ? (
              <ProtectedDatabase database={database} grants={grants} />
            ) : (
              <Segmented
                label={fill(t('roles.use_name'), { name: database.name })}
                hideLabel
                value={!used.has(database.id) ? 'no' : builderOnly.has(database.id) ? 'builder' : 'sql'}
                options={USE}
                optionLabel={(option) => t(option === 'builder' && database.kind !== 'mysql' ? 'roles.use_browse' : USE_LABEL[option])}
                onChange={(option) => onChange(database.id, option)}
              />
            )}
          </li>
        ))}
      </ul>
      {blind && (
        <p role="status" className="mt-2.5 flex items-start gap-2 rounded-md border border-warn-line bg-warn-wash px-2.5 py-2 text-label text-pretty">
          <Icon name="warn" size={16} className="mt-0.75 text-warn" />
          <span>{t('roles.db_warning')}</span>
        </p>
      )}
      {open.length > 0 && (
        <Link to={open.length === 1 ? `/settings/databases/${String(open[0]?.id)}/fields` : '/settings/databases'} className="mt-1.5 inline-flex min-h-control items-center text-label font-medium text-accent-text hover:underline">
          {t('fieldNav.choose')}
        </Link>
      )}
    </Section>
  );
}

/** Who holds a role, each a way to their line on the People page. No other page lists them by their role. */
export function HolderList({ holders }: { holders: readonly User[] }) {
  const [all, setAll] = useState(false);
  const rest = useRef<HTMLAnchorElement>(null);
  // The button that was pressed gives way to the names it stood for.
  useEffect(() => {
    if (all) rest.current?.focus();
  }, [all]);
  const more = holders.length - HOLDERS_SHOWN;
  return (
    <div className="min-w-0">
      <ul className="flex flex-col gap-2">
        {holders.slice(0, all ? undefined : HOLDERS_SHOWN).map((user, index) => (
          <li key={user.id} className="flex items-center gap-2 text-control">
            <PersonMark name={user.name} email={user.email} />
            <Link ref={index === HOLDERS_SHOWN ? rest : undefined} to={`/settings/people?focus=${String(user.id)}`} className="min-w-0 truncate text-accent-text max-phone:py-2.5">
              {user.name === '' ? user.email : user.name}
            </Link>
            {!user.is_active && <span className="ms-auto rounded-xs border border-seam-strong px-1.5 text-label-small text-muted">{t('users.inactive')}</span>}
          </li>
        ))}
      </ul>
      {more > 0 && !all && (
        <button type="button" onClick={() => setAll(true)} className="mt-1 inline-flex min-h-control items-center gap-1 text-label font-medium text-accent-text hover:underline">
          {plural('roles.holders_more', more, String(more))}
          <Icon name="chevronDown" size={16} />
        </button>
      )}
    </div>
  );
}

function Holders({ holders }: { holders: readonly User[] }) {
  return (
    <Section title={t('roles.holders')} count={String(holders.length)}>
      <div className="mt-2">
        {holders.length === 0 ? <p className="text-label text-muted text-pretty">{t('roles.holders_none')}</p> : <HolderList holders={holders} />}
      </div>
    </Section>
  );
}

const CAN: readonly [IconName, 'roles.can_folders' | 'roles.can_dashboards' | 'roles.can_cards' | 'roles.cannot_projects' | 'roles.cannot_locked', string][] = [
  ['check', 'roles.can_folders', 'text-accent-text'],
  ['check', 'roles.can_dashboards', 'text-accent-text'],
  ['check', 'roles.can_cards', 'text-accent-text'],
  ['close', 'roles.cannot_projects', 'text-muted'],
  ['lock', 'roles.cannot_locked', 'text-muted'],
];

function WhatBuildingAllows() {
  return (
    <Section title={t('roles.builder_title')}>
      <ul>
        {CAN.map(([icon, key, tone]) => (
          <li key={key} className="mt-2 flex items-start gap-2 text-label leading-snug text-ink-2">
            <Icon name={icon} size={16} className={`mt-0.5 ${tone}`} />
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

interface SideColumnProps extends DatabasesProps {
  holders: readonly User[];
  /** The role builds in some folder, so what that allows is worth its room. */
  builds: boolean;
}

/** Beside the tree, never inside it: the databases the role uses, its holders, and what building does and does not allow. */
export const SideColumn = memo(function SideColumn({ holders, builds, ...databases }: SideColumnProps) {
  return (
    <aside aria-label={t('roles.side_label')} className="grid gap-px overflow-hidden rounded-sheet bg-seam max-sheet:grid-cols-2 max-phone:grid-cols-1">
      <Databases {...databases} />
      <Holders holders={holders} />
      {builds && <WhatBuildingAllows />}
    </aside>
  );
});
