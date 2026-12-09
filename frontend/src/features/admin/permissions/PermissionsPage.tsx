import { useSearchParams } from 'react-router';

import type { User } from '../../../api/types';
import { EmptyState } from '../../../components/EmptyState';
import { inputClass } from '../../../components/form';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { AdminPage, AdminSection } from '../AdminPage';
import { usePermissions, useUsers } from '../adminQueries';
import { DatabaseGrants } from './DatabaseGrants';
import { FolderGrantTree } from './FolderGrantTree';
import { grantedDatabaseIds, grantedFolderIds, parseUserParam } from './permissionInput';

/** The picked user lives in the address, so a link can open one user's permissions directly. */
export function PermissionsPage() {
  const users = useUsers();
  const [params, setParams] = useSearchParams();
  const userId = parseUserParam(params.get('user'));

  return (
    <AdminPage title={t('admin.permissions')}>
      <QueryView
        query={users}
        empty={{ when: (data) => data.length === 0, message: t('users.empty') }}
        loading={<Skeleton lines={2} />}
      >
        {(data) => {
          const user = data.find((item) => item.id === userId);
          return (
            <>
              <label className="flex max-w-md flex-col gap-1 text-control font-medium">
                {t('permissions.pick_user')}
                <select
                  value={user?.id ?? ''}
                  onChange={(event) => setParams(event.target.value === '' ? {} : { user: event.target.value })}
                  className={inputClass}
                >
                  <option value="">{t('permissions.no_user')}</option>
                  {data.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name === '' ? item.email : `${item.name} (${item.email})`}
                    </option>
                  ))}
                </select>
              </label>
              {user !== undefined && <UserGrants key={user.id} user={user} />}
            </>
          );
        }}
      </QueryView>
    </AdminPage>
  );
}

function UserGrants({ user }: { user: User }) {
  const permissions = usePermissions(user.id);
  // An admin's tree holds every folder and every database, off ones included.
  const tree = useWorkspaceTree();

  return (
    <>
      {user.role === 'admin' && <p className="text-control text-muted">{t('permissions.admin_sees_all')}</p>}
      <QueryView query={permissions} loading={<Skeleton lines={8} />}>
        {(perms) => (
          <QueryView query={tree} loading={<Skeleton lines={8} />}>
            {(data) => (
              <>
                <AdminSection title={t('permissions.folders')}>
                  <p className="text-control text-muted">{t('permissions.folders_hint')}</p>
                  {data.projects.length === 0 ? (
                    <EmptyState message={t('permissions.no_projects')} />
                  ) : (
                    <FolderGrantTree userId={user.id} projects={data.projects} granted={grantedFolderIds(perms)} />
                  )}
                </AdminSection>
                <AdminSection title={t('permissions.databases')}>
                  <p className="text-control text-muted">{t('permissions.databases_hint')}</p>
                  {data.databases.length === 0 ? (
                    <EmptyState message={t('projects.empty')} />
                  ) : (
                    <DatabaseGrants userId={user.id} databases={data.databases} granted={grantedDatabaseIds(perms)} />
                  )}
                </AdminSection>
              </>
            )}
          </QueryView>
        )}
      </QueryView>
    </>
  );
}
