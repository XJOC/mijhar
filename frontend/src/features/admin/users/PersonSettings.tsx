import { apiSend } from '../../../api/client';
import type { User, UserUpdate, WrittenRole } from '../../../api/types';
import { Button, WAITING } from '../../../components/Button';
import { RequestError } from '../../../components/form';
import { t } from '../../../i18n';
import { SuccessLine } from '../../auth/authUi';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { Locked, SettingLine } from '../SettingLine';
import { LinkLine } from './LinkLine';
import { PasswordLine } from './PasswordLine';
import { RoleLine } from './RoleLine';
import { userUpdate } from './userInput';

interface AccountLineProps {
  user: User;
  isSelf: boolean;
  pending: boolean;
  error: unknown;
  onChange: (active: boolean) => void;
}

function AccountLine({ user, isSelf, pending, error, onChange }: AccountLineProps) {
  return (
    <SettingLine label={t('users.account')}>
      <span role="status">{t(user.is_active ? 'users.active' : 'users.inactive')}</span>
      {isSelf ? (
        <Locked>{t('users.self_locked')}</Locked>
      ) : (
        // One button for both ways, so the focus is still on it once the account has changed.
        <Button variant={user.is_active ? 'danger' : 'secondary'} aria-disabled={pending} className={WAITING} onClick={() => !pending && onChange(!user.is_active)}>
          {t(user.is_active ? 'users.deactivate' : 'users.activate')}
        </Button>
      )}
      <RequestError error={error} />
    </SettingLine>
  );
}

export interface PersonSettingsProps {
  user: User;
  isSelf: boolean;
  roles: readonly WrittenRole[];
  /** What their role gives, in one line. */
  gives: string | undefined;
  /** A link asked to change this person's role. */
  asked: boolean;
  /** They were added a moment ago. */
  added: boolean;
  showAccess: () => void;
}

/** What can be changed about one person, a line for each, under the row that was pressed. */
export function PersonSettings({ user, isSelf, roles, gives, asked, added, showAccess }: PersonSettingsProps) {
  const update = useAdminMutation(
    (body: UserUpdate) => apiSend<User>('PUT', `/admin/users/${String(user.id)}`, body),
    // A role or a disabled account changes who holds a role and who sees a folder.
    [adminKeys.users, adminKeys.roles, adminKeys.allViewers],
  );
  // One request writes both the role and the account, so what failed stands beside the one that was changed.
  const roleRefused = update.isError && update.variables.role_id !== user.role_id;
  return (
    <div className="animate-swap ps-17 pe-5 pb-3 max-phone:px-4">
      {added && !user.has_password && (
        <div className="pt-1 pb-2">
          <SuccessLine>{t('users.added')}</SuccessLine>
        </div>
      )}
      <dl>
        <RoleLine
          user={user} isSelf={isSelf} roles={roles} gives={gives} showAccess={showAccess} focused={asked}
          sending={update.isPending ? update.variables.role_id : null} error={roleRefused ? update.error : null}
          save={(roleId, done) => update.mutate(userUpdate(user, { role_id: roleId }), { onSuccess: done })}
        />
        <PasswordLine user={user} isSelf={isSelf} />
        <LinkLine user={user} isSelf={isSelf} />
        <AccountLine
          user={user} isSelf={isSelf} pending={update.isPending} error={roleRefused ? null : update.error}
          onChange={(active) => update.mutate(userUpdate(user, { is_active: active }))}
        />
      </dl>
    </div>
  );
}
