import { apiSend } from '../../../api/client';
import type { User, UserUpdate } from '../../../api/types';
import { Button } from '../../../components/Button';
import { RequestError, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { UnlinkAction } from './UnlinkAction';
import { ROLE_LABELS, ROLES, toRole, userUpdate } from './userInput';

interface UserRowProps {
  user: User;
  /** The signed-in admin; the server refuses to demote or disable them, so the controls are off too. */
  isSelf: boolean;
}

export function UserRow({ user, isSelf }: UserRowProps) {
  const update = useAdminMutation(
    (body: UserUpdate) => apiSend<User>('PUT', `/admin/users/${String(user.id)}`, body),
    [adminKeys.users],
  );
  const locked = isSelf || update.isPending;
  const lockHint = isSelf ? t('users.self_locked') : undefined;

  return (
    <tr className="border-t border-border align-top">
      <td className="py-2 pe-3" dir="ltr">
        <span className="block text-end">{user.email}</span>
      </td>
      <td className="py-2 pe-3">
        {user.name}
        {isSelf && <span className="ms-2 text-xs text-text-muted">({t('users.self')})</span>}
      </td>
      <td className="py-2 pe-3">
        <select
          aria-label={t('users.role')}
          value={user.role}
          disabled={locked}
          title={lockHint}
          onChange={(event) => {
            const role = toRole(event.target.value);
            if (role !== undefined) {
              update.mutate(userUpdate(user, { role }));
            }
          }}
          className={inputClass}
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {t(ROLE_LABELS[role])}
            </option>
          ))}
        </select>
      </td>
      <td className="py-2 pe-3">
        <span className={user.is_active ? 'text-positive' : 'text-text-muted'}>
          {t(user.is_active ? 'users.active' : 'users.inactive')}
        </span>
      </td>
      <td className="py-2">
        <div className="flex flex-col items-start gap-1">
          <Button
            variant={user.is_active ? 'danger' : 'secondary'}
            disabled={locked}
            title={lockHint}
            onClick={() => update.mutate(userUpdate(user, { is_active: !user.is_active }))}
          >
            {t(user.is_active ? 'users.deactivate' : 'users.activate')}
          </Button>
          <RequestError error={update.error} />
          <UnlinkAction userId={user.id} isLinked={user.is_linked} isSelf={isSelf} />
          {isSelf && <span className="text-xs text-text-muted">{t('users.self_locked')}</span>}
        </div>
      </td>
    </tr>
  );
}
