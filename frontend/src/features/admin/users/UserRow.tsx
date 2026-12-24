import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import { apiSend } from '../../../api/client';
import type { User, UserUpdate, WrittenRole } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { RequestError } from '../../../components/form';
import { bodyCellClass, bodyRowClass } from '../../../components/tableStyles';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { SuccessLine } from '../../auth/authUi';
import { RoleCell } from './RoleCell';
import { UnlinkAction } from './UnlinkAction';
import { userUpdate } from './userInput';

/** A dot and a word, never colour alone (DESIGN.md, Syntax State Rule). */
function ActiveStatus({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.75 whitespace-nowrap text-ink-2">
      <span aria-hidden="true" className={`size-1.75 rounded-full ${active ? 'bg-up' : 'bg-muted'}`} />
      {t(active ? 'users.active' : 'users.inactive')}
    </span>
  );
}

// Only an admin who opens it downloads the dialog.
const PasswordDialog = lazy(() => import('./PasswordDialog').then((module) => ({ default: module.PasswordDialog })));

function PasswordStatus({ isSet }: { isSet: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.75 whitespace-nowrap text-ink-2">
      <span aria-hidden="true" className={`size-1.75 rounded-full ${isSet ? 'bg-up' : 'bg-muted'}`} />
      {t(isSet ? 'users.password_set' : 'users.password_unset')}
    </span>
  );
}

/** The set-password button, its dialog, and the line that says what the save did. */
function PasswordAction({ user, isSelf }: { user: User; isSelf: boolean }) {
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  // The dialog is modal until it unmounts, so focus can only go back once it is gone.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open && wasOpen.current) {
      opener.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open]);
  return (
    <>
      <button ref={opener} type="button" onClick={() => setOpen(true)} className={buttonClass()}>
        {t(user.has_password ? 'users.change_password' : 'users.set_password')}
      </button>
      {open && (
        <Suspense fallback={null}>
          <PasswordDialog
            user={user}
            isSelf={isSelf}
            onClose={() => {
              setOpen(false);
            }}
            onSaved={() => {
              setSaved(true);
              setOpen(false);
            }}
          />
        </Suspense>
      )}
      {saved && <SuccessLine>{t(isSelf ? 'pwdialog.saved_self' : 'pwdialog.saved_other')}</SuccessLine>}
    </>
  );
}

function useUserUpdate(user: User) {
  return useAdminMutation(
    (body: UserUpdate) => apiSend<User>('PUT', `/admin/users/${String(user.id)}`, body),
    // A role or a disabled account changes who holds a role and who sees a folder.
    [adminKeys.users, adminKeys.roles, adminKeys.allViewers],
  );
}

interface RowActionsProps {
  user: User;
  isSelf: boolean;
  update: ReturnType<typeof useUserUpdate>;
}

function RowActions({ user, isSelf, update }: RowActionsProps) {
  const locked = isSelf || update.isPending;
  const lockHint = isSelf ? t('users.self_locked') : undefined;
  return (
    <div className="flex flex-col items-start gap-1 max-phone:[&>div]:max-w-full">
      <div className="flex flex-wrap items-center gap-1.5">
        <PasswordAction user={user} isSelf={isSelf} />
        <Button
          variant={user.is_active ? 'danger' : 'secondary'}
          disabled={locked}
          title={lockHint}
          onClick={() => update.mutate(userUpdate(user, { is_active: !user.is_active }))}
        >
          {t(user.is_active ? 'users.deactivate' : 'users.activate')}
        </Button>
      </div>
      <RequestError error={update.error} />
      <UnlinkAction userId={user.id} isLinked={user.is_linked} isSelf={isSelf} />
      {isSelf && <span className="text-label-small text-muted">{t('users.self_locked')}</span>}
    </div>
  );
}

const CELL = `${bodyCellClass} max-phone:block max-phone:border-b-0 max-phone:px-0 max-phone:py-0.5`;

interface UserRowProps {
  user: User;
  isSelf: boolean;
  roles: readonly WrittenRole[];
  /** What their role gives, in one line. */
  gives: string | undefined;
  focused: boolean;
  showAccess: () => void;
}

export function UserRow({ user, isSelf, roles, gives, focused, showAccess }: UserRowProps) {
  const update = useUserUpdate(user);
  const locked = isSelf || update.isPending;
  const lockHint = isSelf ? t('users.self_locked') : undefined;

  return (
    // At 760px and below a row is a card: name and state, then the email, the role and the actions.
    <tr className={`${bodyRowClass} align-top max-phone:grid max-phone:grid-cols-[minmax(0,1fr)_auto] max-[320px]:flex max-[320px]:flex-col max-phone:border-b max-phone:border-grid max-phone:px-3 max-phone:py-2.5 max-phone:last:border-b-0`}>
      <td className={`${CELL} max-phone:col-start-1 max-phone:row-start-1`}>
        <bdi className="wrap-anywhere">{user.name}</bdi>
        {isSelf && <span className="ms-2 inline-block text-label-small whitespace-nowrap text-muted">({t('users.self')})</span>}
        {user.joined_by_sign_in && <span className="block text-label-small text-muted">{t('users.joined_by_sign_in')}</span>}
      </td>
      <td className={`${CELL} max-phone:col-span-2 max-phone:row-start-2`}>
        <bdi dir="ltr" className="font-mono text-figure whitespace-nowrap text-ink-2 max-phone:break-all max-phone:whitespace-normal">
          {user.email}
        </bdi>
      </td>
      <td className={`${CELL} max-phone:col-span-2 max-phone:row-start-3`}>
        <RoleCell user={user} showAccess={showAccess} roles={roles} gives={gives} locked={locked} hint={lockHint} focused={focused} save={(body, done) => update.mutate(body, { onSuccess: done })} />
      </td>
      <td className={`${CELL} max-phone:col-start-2 max-phone:row-start-1 max-[320px]:order-first`}>
        <ActiveStatus active={user.is_active} />
      </td>
      <td className={`${CELL} max-sheet:hidden max-phone:hidden`}>
        <PasswordStatus isSet={user.has_password} />
      </td>
      <td className={`${CELL} max-phone:col-span-2 max-phone:row-start-4`}>
        <RowActions user={user} isSelf={isSelf} update={update} />
      </td>
    </tr>
  );
}
