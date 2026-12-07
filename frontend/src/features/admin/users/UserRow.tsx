import { apiSend } from '../../../api/client';
import type { User, UserUpdate } from '../../../api/types';
import { Button } from '../../../components/Button';
import { RequestError, inputClass } from '../../../components/form';
import { bodyCellClass, bodyRowClass } from '../../../components/tableStyles';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { UnlinkAction } from './UnlinkAction';
import { ROLE_LABELS, ROLES, toRole, userUpdate } from './userInput';

interface UserRowProps {
  user: User;
  /** The signed-in admin; the server refuses to demote or disable them, so the controls are off too. */
  isSelf: boolean;
}

/** A dot and a word, never colour alone (DESIGN.md, Syntax State Rule). */
function ActiveStatus({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.75 whitespace-nowrap text-ink-2">
      <span aria-hidden="true" className={`size-1.75 rounded-full ${active ? 'bg-up' : 'bg-muted'}`} />
      {t(active ? 'users.active' : 'users.inactive')}
    </span>
  );
}

export function UserRow({ user, isSelf }: UserRowProps) {
  const update = useAdminMutation(
    (body: UserUpdate) => apiSend<User>('PUT', `/admin/users/${String(user.id)}`, body),
    [adminKeys.users],
  );
  const locked = isSelf || update.isPending;
  const lockHint = isSelf ? t('users.self_locked') : undefined;

  return (
    <tr className={`${bodyRowClass} align-top`}>
      <td className={bodyCellClass} dir="ltr">
        <span className="block text-end font-mono text-figure">{user.email}</span>
      </td>
      <td className={bodyCellClass}>
        {user.name}
        {isSelf && <span className="ms-2 text-label-small text-muted">({t('users.self')})</span>}
      </td>
      <td className={bodyCellClass}>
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
      <td className={bodyCellClass}>
        <ActiveStatus active={user.is_active} />
      </td>
      <td className={bodyCellClass}>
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
          {isSelf && <span className="text-label-small text-muted">{t('users.self_locked')}</span>}
        </div>
      </td>
    </tr>
  );
}
