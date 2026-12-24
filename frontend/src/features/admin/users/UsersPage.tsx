import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Skeleton } from '../../../components/Skeleton';
import { headCellClass } from '../../../components/tableStyles';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { AdminSection } from '../AdminPage';
import { FailedBox } from '../roles/FailedBox';
import { useRoleData, type RoleData } from '../roles/useRoleData';
import { NewUserForm } from './NewUserForm';
import { PersonAccess } from './PersonAccess';
import { roleSentences } from './roleSentences';
import { UserRow } from './UserRow';

/** Each person and their one role: the first view of the people and permissions page. */
export function UsersPage() {
  const loaded = useRoleData();
  return (
    <div className="flex min-w-0 flex-col gap-4 wrap-anywhere max-phone:[&_:focus-visible:not(dialog_*)]:scroll-mt-28
      max-phone:[&_button:not(dialog_button)]:min-h-11 max-phone:[&_button:not(dialog_button)]:h-auto max-phone:[&_button:not(dialog_button)]:whitespace-normal">
      <h2 className="sr-only">{t('admin.users')}</h2>
      <p className="text-control text-muted text-pretty">{t('users.lede')}</p>
      {loaded.status === 'loading' && <Skeleton lines={8} />}
      {loaded.status === 'error' && <FailedBox title={t('users.failed_title')} error={loaded.error} onRetry={loaded.retry} />}
      {loaded.status === 'ready' && <People data={loaded.data} />}
    </div>
  );
}

function People({ data }: { data: RoleData }) {
  const sentences = useMemo(() => roleSentences(data.index, data.databases, data.roles), [data.index, data.databases, data.roles]);
  return (
    <>
      <AdminSection title={t('users.add')}>
        <NewUserForm roles={data.roles} sentences={sentences} />
      </AdminSection>
      <AdminSection title={t('users.list')}>
        <UsersTable data={data} sentences={sentences} />
      </AdminSection>
    </>
  );
}

function UsersTable({ data, sentences }: { data: RoleData; sentences: ReadonlyMap<number, string> }) {
  const me = useMe();
  const [selected, setSelected] = useState<number | null>(null);
  const person = selected === null ? undefined : data.users.find((user) => user.id === selected);
  const role = person && data.roles.find((item) => item.id === person.role_id);
  const [params] = useSearchParams();
  // `user` is what the removed per-person screen took; its old links land on the person's row.
  const focus = params.get('focus') ?? params.get('user');
  if (data.users.length === 0) {
    return <p className="text-control text-muted">{t('users.empty')}</p>;
  }
  return (
    // Inside its section the table bleeds to the edges, so it is not a frame within a frame.
    // `relative` holds the header's sr-only text inside the scrolling box; outside it, it would widen the page on a phone.
    <div role="region" aria-label={t('users.list')} tabIndex={0} className="relative -mx-5 -mb-5 overflow-x-auto max-phone:-mx-4 max-phone:-mb-4">
      <table className="w-full border-separate border-spacing-0 text-control max-phone:block">
        <thead className="max-phone:hidden">
          <tr>
            <th className={headCellClass}>{t('users.name')}</th>
            <th className={headCellClass}>{t('users.email')}</th>
            <th className={headCellClass}>{t('users.role')}</th>
            <th className={headCellClass}>{t('users.status')}</th>
            <th className={`${headCellClass} max-sheet:hidden`}>{t('users.password')}</th>
            <th className={headCellClass}>
              <span className="sr-only">{t('users.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody className="max-phone:block">
          {data.users.map((user) => (
            <UserRow
              key={user.id} user={user} isSelf={user.id === me.data?.id} roles={data.roles}
              gives={sentences.get(user.role_id)} focused={String(user.id) === focus}
              showAccess={() => setSelected(user.id)}
            />
          ))}
        </tbody>
      </table>
      {person && role && (
        <PersonAccess user={person} role={role} index={data.index} databases={data.databases} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
