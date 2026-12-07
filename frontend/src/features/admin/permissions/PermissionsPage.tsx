import { useSearchParams } from 'react-router';

import type { User } from '../../../api/types';
import { inputClass } from '../../../components/form';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { AdminPage, AdminSection } from '../AdminPage';
import { usePermissions, useProjects, useUsers } from '../adminQueries';
import { ProjectGrantCard } from './ProjectGrantCard';
import { grantFor, grantedFolderIds, parseUserParam } from './permissionInput';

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
  const projects = useProjects();

  return (
    <AdminSection title={t('permissions.projects')}>
      {user.role === 'admin' && <p className="text-control text-muted">{t('permissions.admin_sees_all')}</p>}
      <QueryView query={permissions} loading={<Skeleton lines={4} />}>
        {(perms) => (
          <QueryView
            query={projects}
            empty={{ when: (data) => data.length === 0, message: t('projects.empty') }}
            loading={<Skeleton lines={4} />}
          >
            {(data) => (
              <ul className="flex flex-col gap-3">
                {data.map((project) => (
                  <ProjectGrantCard
                    key={project.id}
                    userId={user.id}
                    project={project}
                    grant={grantFor(perms, project.id)}
                    folderIds={grantedFolderIds(perms, project.id)}
                  />
                ))}
              </ul>
            )}
          </QueryView>
        )}
      </QueryView>
    </AdminSection>
  );
}
