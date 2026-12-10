import { Link } from 'react-router';

import type { WrittenRole } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import type { FolderIndex } from '../roles/folderIndex';
import { LevelWord } from '../roles/LevelWord';
import { roleLabel } from '../roles/roleName';
import { quoted } from '../roles/sentence';
import { rolesOfFolder, type FolderRole } from './rolesOfFolder';

const ROW = 'grid grid-cols-[minmax(0,1fr)_84px_minmax(0,1fr)_110px] items-center gap-x-3 border-t border-grid py-1.5 first:border-t-0 @max-[560px]:grid-cols-[minmax(0,1fr)_auto] @max-[560px]:gap-y-0.5';

/** Where the level comes from: this folder's own grant, one above it, or the admin role's everything. */
function from(index: FolderIndex, folder: number, source: number | null): string {
  if (source === null) {
    return t('roles.everything');
  }
  return source === folder ? t('access.here') : fill(t('access.from'), { name: quoted(index.nodes.get(source)?.name ?? '') });
}

function RoleLine({ index, folder, item }: { index: FolderIndex; folder: number; item: FolderRole }) {
  const { role, level, source } = item;
  return (
    <li className={ROW}>
      {role.is_admin ? (
        <span className="min-w-0 truncate font-medium">{roleLabel(role)}</span>
      ) : (
        <Link to={`/settings/people/roles/${String(role.id)}`} className="min-w-0 truncate font-medium text-accent-text max-phone:py-2">
          {role.name}
        </Link>
      )}
      <LevelWord level={level} />
      <span className="min-w-0 text-label text-muted">{from(index, folder, source)}</span>
      <span className="text-label text-ink-2 @max-[560px]:text-end">{plural('roles.people', role.users, String(role.users))}</span>
    </li>
  );
}

/** The roles that see one folder, under its row. Roles, not people's names. */
export function FolderRoles({ index, roles, folder }: { index: FolderIndex; roles: readonly WrittenRole[]; folder: number }) {
  const found = rolesOfFolder(index, roles, folder);
  const label = fill(t('access.folder_roles'), { name: quoted(index.nodes.get(folder)?.name ?? '') });
  return (
    <div className="relative border-t border-grid bg-panel-2 px-3.5 py-1">
      <ul aria-label={label}>
        {found.map((item) => (
          <RoleLine key={item.role.id} index={index} folder={folder} item={item} />
        ))}
      </ul>
      {found.every((item) => item.role.is_admin) && (
        <p className="border-t border-grid py-2 text-label text-muted text-pretty">
          {t('access.only_admin')}{' '}
          <Link to="/settings/people/roles" className="text-accent-text">
            {t('admin.roles')}
          </Link>
        </p>
      )}
    </div>
  );
}
