import type { User } from '../../../api/types';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { headCellClass } from '../../../components/tableStyles';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { AdminPage, AdminSection } from '../AdminPage';
import { useUsers } from '../adminQueries';
import { NewUserForm } from './NewUserForm';
import { UserRow } from './UserRow';

export function UsersPage() {
  const users = useUsers();
  return (
    <AdminPage title={t('admin.users')}>
      <AdminSection title={t('users.add')}>
        <p className="text-control text-muted">{t('users.add_hint')}</p>
        <NewUserForm />
      </AdminSection>
      <AdminSection title={t('users.list')}>
        <QueryView
          query={users}
          empty={{ when: (data) => data.length === 0, message: t('users.empty') }}
          loading={<Skeleton lines={5} />}
        >
          {(data) => <UsersTable users={data} />}
        </QueryView>
      </AdminSection>
    </AdminPage>
  );
}

function UsersTable({ users }: { users: User[] }) {
  const me = useMe();
  return (
    // Inside its section the table bleeds to the edges, so it is not a frame within a frame.
    // `relative` holds the header's sr-only text inside the scrolling box; outside it, it would widen the page on a phone.
    <div className="relative -mx-4 -mb-4 overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-control">
        <thead>
          <tr>
            <th className={headCellClass}>{t('users.email')}</th>
            <th className={headCellClass}>{t('users.name')}</th>
            <th className={headCellClass}>{t('users.role')}</th>
            <th className={headCellClass}>{t('users.status')}</th>
            <th className={headCellClass}>{t('users.password')}</th>
            <th className={headCellClass}>
              <span className="sr-only">{t('users.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <UserRow key={user.id} user={user} isSelf={user.id === me.data?.id} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
