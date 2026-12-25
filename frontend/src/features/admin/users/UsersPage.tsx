import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { FailedBox } from '../../../components/FailedBox';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { roleLabel } from '../roles/roleName';
import { useRoleData, type RoleData } from '../roles/useRoleData';
import { RowsLoading } from '../RowsLoading';
import { AddPerson } from './AddPerson';
import { PersonAccess } from './PersonAccess';
import { PersonRow } from './PersonRow';
import { PersonSettings } from './PersonSettings';
import { roleSentences } from './roleSentences';

/** Each person and their one role: the first view of the people and permissions page. */
export function UsersPage() {
  const loaded = useRoleData();
  const [params] = useSearchParams();
  // `user` is what the removed per-person screen took; its old links land on the person's row.
  const asked = params.get('focus') ?? params.get('user');
  return (
    <div className="flex min-w-0 flex-col gap-4 wrap-anywhere max-phone:[&_:focus-visible:not(dialog_*)]:scroll-mt-28
      max-phone:[&_button:not(dialog_button)]:min-h-11 max-phone:[&_button:not(dialog_button)]:h-auto max-phone:[&_button:not(dialog_button)]:whitespace-normal">
      <h2 className="sr-only">{t('admin.users')}</h2>
      {loaded.status === 'loading' && <RowsLoading label={t('users.loading')} />}
      {loaded.status === 'error' && <FailedBox title={t('users.failed_title')} error={loaded.error} onRetry={loaded.retry} />}
      {loaded.status === 'ready' && <People key={asked} data={loaded.data} asked={asked === null ? null : Number(asked)} />}
    </div>
  );
}

/** Whose row opened without a press on it: a link asked for them, or they were added a moment ago. */
interface Arrival {
  id: number;
  by: 'link' | 'adding';
}

function People({ data, asked }: { data: RoleData; asked: number | null }) {
  const me = useMe();
  const sentences = useMemo(() => roleSentences(data.index, data.databases, data.roles), [data.index, data.databases, data.roles]);
  const [open, setOpen] = useState(asked);
  const [arrival, setArrival] = useState<Arrival | null>(asked === null ? null : { id: asked, by: 'link' });
  /** Whose access the dialog shows. */
  const [shown, setShown] = useState<number | null>(null);
  const roleOf = (id: number) => data.roles.find((role) => role.id === id);
  const arrived = (id: number, by: Arrival['by']) => arrival?.id === id && arrival.by === by;
  const person = data.users.find((user) => user.id === shown);
  const role = person && roleOf(person.role_id);

  return (
    <>
      <AddPerson
        roles={data.roles}
        sentences={sentences}
        onAdded={(user) => {
          setArrival({ id: user.id, by: 'adding' });
          setOpen(user.id);
        }}
      />
      <ul aria-label={t('users.list')} className="divide-y divide-grid overflow-hidden rounded-sheet bg-panel">
        {data.users.map((user) => {
          const isSelf = user.id === me.data?.id;
          const held = roleOf(user.role_id);
          const gives = sentences.get(user.role_id);
          return (
            <PersonRow
              key={user.id} user={user} isSelf={isSelf} role={held === undefined ? t('users.role_written') : roleLabel(held)} gives={gives}
              open={open === user.id} added={arrived(user.id, 'adding')}
              onToggle={() => {
                setArrival(null);
                setOpen(open === user.id ? null : user.id);
              }}
            >
              <PersonSettings
                user={user} isSelf={isSelf} roles={data.roles} gives={gives}
                asked={arrived(user.id, 'link')} added={arrived(user.id, 'adding')} showAccess={() => setShown(user.id)}
              />
            </PersonRow>
          );
        })}
      </ul>
      {person && role && (
        <PersonAccess user={person} role={role} index={data.index} databases={data.databases} onClose={() => setShown(null)} />
      )}
    </>
  );
}
