import { useMemo, useState } from 'react';

import type { User, WrittenRole } from '../../../api/types';
import { Button } from '../../../components/Button';
import { Dialog } from '../../../components/Dialog';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { pathTo, type FolderIndex } from '../roles/folderIndex';
import { accessMap, accessOf, grantsOf } from '../roles/grants';
import { LevelWord } from '../roles/LevelWord';
import { roleLabel } from '../roles/roleName';
import { SearchField } from '../roles/SearchField';
import { quoted } from '../roles/sentence';
import { DatabaseName } from '../roles/SideColumn';
import { matchesName } from '../roles/treeRows';
import type { RoleDatabaseView } from '../roles/useRoleData';

interface Props {
  user: User;
  role: WrittenRole;
  index: FolderIndex;
  databases: readonly RoleDatabaseView[];
  onClose: () => void;
}

// Reuse the editor's inheritance rules. Ancestors on the way to a grant only reveal their names.
function describe(index: FolderIndex, role: WrittenRole, databases: readonly RoleDatabaseView[]) {
  const grants = grantsOf(role);
  const access = accessMap(index, grants.folders);
  const folders = index.ids.flatMap((id) => {
    const { level, grantBelow, source } = accessOf(access, id);
    if (!role.is_admin && level === 'no' && !grantBelow) return [];
    const path = pathTo(index, id);
    const inherited = source !== null && source !== id ? index.nodes.get(source)?.name : undefined;
    return [{
      id, path, inherited,
      level: role.is_admin ? 'build' as const : level,
    }];
  });
  return {
    folders,
    builds: role.is_admin || folders.some((folder) => folder.level === 'build'),
    databases: databases.filter((db) => role.is_admin || grants.databases.has(db.id)).map((db) => ({
      ...db,
      selected: !role.is_admin && grants.scopes?.get(db.id) === 'selected',
      builder_only: !role.is_admin && grants.builderOnly.has(db.id),
    })),
  };
}

type Summary = ReturnType<typeof describe>;

function Folders({ folders }: Pick<Summary, 'folders'>) {
  return (
    <section>
      <h3 className="font-semibold">{t('access.folders')}</h3>
      <p className="mt-1 text-label text-muted">{t('users.access_view')}</p>
      <ul className="mt-1 divide-y divide-seam">
        {folders.map(({ id, path, inherited, level }) => (
          <li key={id} className="flex items-start justify-between gap-3 py-2 max-[320px]:flex-col max-[320px]:gap-1">
            <div className="min-w-0 wrap-anywhere">
              {path.map((node) => (
                <span key={node.id} className={id === node.id ? 'font-medium' : 'text-muted'}>
                  <bdi>{node.name}</bdi>{id !== node.id && ' / '}
                </span>
              ))}
              {level === 'no' && <p className="text-label text-muted">{t('users.access_path_hint')}</p>}
              {inherited !== undefined && <p className="text-label text-muted">{fill(t('access.from'), { name: quoted(inherited) })}</p>}
            </div>
            {level === 'no'
              ? <span className="shrink-0 text-label text-muted">{t('users.access_path')}</span>
              : <LevelWord level={level} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function databaseActions(db: Summary['databases'][number], builds: boolean) {
  if (db.field_suspended) return t('fieldLabels.suspended');
  if (db.selected) return t('fieldLabels.selected');
  if (!builds) return t('users.access_tables');
  if (db.builder_only) return t(db.kind === 'mysql' ? 'users.access_builder' : 'users.access_tables');
  return t(db.kind === 'mysql' ? 'users.access_mysql' : 'users.access_sql');
}

function Databases({ databases, builds }: Pick<Summary, 'databases' | 'builds'>) {
  return (
    <section>
      <h3 className="font-semibold">{t('roles.databases')}</h3>
      <ul className="mt-1 divide-y divide-seam">
        {databases.map((db) => (
          <li key={db.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 wrap-anywhere">
            <DatabaseName database={db} />
            {(db.is_active || db.field_suspended) && (
              <span className="text-label text-ink-2">
                {databaseActions(db, builds)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Permissions({ summary }: { summary: Summary }) {
  const [search, setSearch] = useState('');
  const query = search.trim();
  const folders = query ? summary.folders.filter(({ path }) => path.some((node) => matchesName(node.name, query))) : summary.folders;
  const databases = query ? summary.databases.filter((db) => matchesName(db.name, query)) : summary.databases;
  if (!summary.folders.length && !summary.databases.length) return <p>{t('users.access_empty')}</p>;
  return (
    <>
      <SearchField label={t('users.access_search')} placeholder={t('users.access_search')} value={search} onChange={setSearch} className="shrink-0" />
      {!folders.length && !databases.length && <p role="status">{t('users.access_no_match')}</p>}
      {folders.length > 0 && <Folders folders={folders} />}
      {databases.length > 0 && <Databases databases={databases} builds={summary.builds} />}
      {!query && !summary.databases.some((db) => db.is_active) && (
        <p className="text-label text-muted">{t('users.access_no_database')}</p>
      )}
    </>
  );
}

export function PersonAccess({ user, role, index, databases, onClose }: Props) {
  const summary = useMemo(() => describe(index, role, databases), [index, role, databases]);
  return (
    <Dialog title={t('users.show_access')} onClose={onClose} onSubmit={() => undefined}
      actions={<Button onClick={onClose}>{t('action.close')}</Button>}>
      <div role="region" aria-label={t('users.show_access')} tabIndex={0}
        className="flex min-h-0 flex-col gap-3 overflow-y-auto text-control wrap-anywhere focus-visible:-outline-offset-2">
        <div>
          <p className="font-medium"><bdi>{user.name || user.email}</bdi> · <bdi>{roleLabel(role)}</bdi></p>
          {user.name && <bdi dir="ltr" className="text-label text-muted">{user.email}</bdi>}
        </div>
        {!user.is_active && <p className="text-label text-warn">{t('users.access_inactive')}</p>}
        {role.is_admin && <p>{t(summary.databases.some((db) => db.field_suspended) ? 'fieldLabels.admin' : 'users.access_admin')}</p>}
        {(!role.is_admin || summary.folders.length > 0 || summary.databases.length > 0) && <Permissions summary={summary} />}
      </div>
    </Dialog>
  );
}
