import type { WorkspaceDatabase } from '../../../api/types';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { BrowseSwitch } from '../roles/BrowseSwitch';
import type { Grants } from '../roles/grants';
import { quoted } from '../roles/sentence';
import { DatabaseName } from '../roles/SideColumn';
import type { ExtraChange } from './extraChange';
import { ExtraTag, RoleTag, RowAction } from './Tags';

interface RowProps {
  database: WorkspaceDatabase;
  fromRole: boolean;
  added: boolean;
  change: ExtraChange;
}

function DatabaseRow({ database, fromRole, added, change }: RowProps) {
  const toggle = () =>
    change.save([{ kind: 'database', id: database.id, grant: !added }], fill(t(added ? 'person.removed_db' : 'person.added_db'), { name: quoted(database.name) }));
  return (
    <li className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1">
      <DatabaseName database={database} />
      {fromRole ? <RoleTag /> : <BrowseSwitch name={database.name} on={added} disabled={change.pending} onToggle={toggle} />}
      {fromRole && added && (
        <span className="col-span-2 flex flex-wrap items-center gap-x-2 text-label-small text-muted">
          <span>{t('person.redundant_db')}</span>
          <RowAction disabled={change.pending} onClick={toggle}>
            {t('person.remove_it')}
          </RowAction>
        </span>
      )}
      {!fromRole && added && (
        <span className="col-span-2">
          <ExtraTag />
        </span>
      )}
    </li>
  );
}

/** Browsing is a grant on the database itself: read where the role gives it, a switch where it does not. */
export function PersonDatabases({ databases, role, extra, change }: { databases: readonly WorkspaceDatabase[]; role: Grants; extra: Grants; change: ExtraChange }) {
  const browsed = databases.filter((database) => role.databases.has(database.id) || extra.databases.has(database.id)).length;
  return (
    <aside aria-label={t('permissions.databases')} className="overflow-hidden rounded-md border border-seam bg-panel">
      <section className="px-3.5 pt-3 pb-3.5">
        <h2 className="flex items-baseline justify-between gap-2 text-control font-semibold">
          {t('permissions.can_browse_tables')}
          <span className="font-mono text-mono-small font-normal text-muted">{`${String(browsed)}/${String(databases.length)}`}</span>
        </h2>
        <p className="mt-2 text-label text-muted">{databases.length === 0 ? t('roles.no_databases') : t('person.db_hint')}</p>
        <ul>
          {databases.map((database) => (
            <DatabaseRow key={database.id} database={database} fromRole={role.databases.has(database.id)} added={extra.databases.has(database.id)} change={change} />
          ))}
        </ul>
      </section>
    </aside>
  );
}
