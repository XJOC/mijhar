import { useSearchParams } from 'react-router';

import type { User, WrittenRole } from '../../../api/types';
import { errorMessage } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { headCellClass } from '../../../components/tableStyles';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { AdminPage, AdminSection } from '../AdminPage';
import { useRoles, useUsers } from '../adminQueries';
import { NewUserForm } from './NewUserForm';
import { UserRow } from './UserRow';

const NO_ROLES: readonly WrittenRole[] = [];

export function UsersPage() {
  const users = useUsers();
  const roles = useRoles();
  const written = roles.data ?? NO_ROLES;
  return (
    <AdminPage title={t('admin.users')}>
      <p className="-mt-4 text-control text-muted text-pretty">{t('users.lede')}</p>
      <AdminSection title={t('users.add')}>
        <NewUserForm roles={written} />
      </AdminSection>
      <AdminSection title={t('users.list')}>
        {roles.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-control text-ink-2">
            <span className="text-pretty">
              {t('users.roles_failed')} {errorMessage(roles.error)}
            </span>
            <Button onClick={() => void roles.refetch()}>{t('action.retry')}</Button>
          </div>
        )}
        {roles.isPending ? (
          <Skeleton lines={5} />
        ) : (
          <QueryView query={users} empty={{ when: (data) => data.length === 0, message: t('users.empty') }} loading={<Skeleton lines={5} />}>
            {(data) => <UsersTable users={data} roles={written} />}
          </QueryView>
        )}
      </AdminSection>
    </AdminPage>
  );
}

function UsersTable({ users, roles }: { users: User[]; roles: readonly WrittenRole[] }) {
  const me = useMe();
  const [params] = useSearchParams();
  const focus = params.get('focus');
  return (
    // Inside its section the table bleeds to the edges, so it is not a frame within a frame.
    // `relative` holds the header's sr-only text inside the scrolling box; outside it, it would widen the page on a phone.
    <div className="relative -mx-4 -mb-4 overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-control max-phone:block">
        <thead className="max-phone:hidden">
          <tr>
            <th className={headCellClass}>{t('users.name')}</th>
            <th className={headCellClass}>{t('users.email')}</th>
            <th className={headCellClass}>{t('users.role')}</th>
            <th className={headCellClass}>{t('users.status')}</th>
            <th className={`${headCellClass} max-[1061px]:hidden`}>{t('users.password')}</th>
            <th className={headCellClass}>
              <span className="sr-only">{t('users.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody className="max-phone:block">
          {users.map((user) => (
            <UserRow key={user.id} user={user} isSelf={user.id === me.data?.id} roles={roles} focused={String(user.id) === focus} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
