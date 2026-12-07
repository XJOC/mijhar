import type { User } from '../../../api/types';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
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
        <p className="text-sm text-text-muted">{t('users.add_hint')}</p>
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
    <div className="overflow-x-auto">
      <table className="w-full text-start text-sm">
        <thead className="text-text-muted">
          <tr>
            <th className="pb-2 pe-3 text-start font-medium">{t('users.email')}</th>
            <th className="pb-2 pe-3 text-start font-medium">{t('users.name')}</th>
            <th className="pb-2 pe-3 text-start font-medium">{t('users.role')}</th>
            <th className="pb-2 pe-3 text-start font-medium">{t('users.status')}</th>
            <th className="pb-2 text-start font-medium">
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
