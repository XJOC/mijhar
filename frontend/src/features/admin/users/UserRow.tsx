import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import { apiSend } from '../../../api/client';
import type { Role, User, UserUpdate } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { RequestError, inputClass } from '../../../components/form';
import { bodyCellClass, bodyRowClass } from '../../../components/tableStyles';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { SuccessLine } from '../../auth/authUi';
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

interface RoleSelectProps {
  role: Role;
  locked: boolean;
  hint: string | undefined;
  onChange: (role: Role) => void;
}

function RoleSelect({ role, locked, hint, onChange }: RoleSelectProps) {
  return (
    <select
      aria-label={t('users.role')}
      value={role}
      disabled={locked}
      title={hint}
      onChange={(event) => {
        const picked = toRole(event.target.value);
        if (picked !== undefined) {
          onChange(picked);
        }
      }}
      className={inputClass}
    >
      {ROLES.map((option) => (
        <option key={option} value={option}>
          {t(ROLE_LABELS[option])}
        </option>
      ))}
    </select>
  );
}

function useUserUpdate(user: User) {
  return useAdminMutation(
    (body: UserUpdate) => apiSend<User>('PUT', `/admin/users/${String(user.id)}`, body),
    [adminKeys.users],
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
    <div className="flex flex-col items-start gap-1">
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

export function UserRow({ user, isSelf }: UserRowProps) {
  const update = useUserUpdate(user);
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
        <RoleSelect role={user.role} locked={locked} hint={lockHint} onChange={(role) => update.mutate(userUpdate(user, { role }))} />
      </td>
      <td className={bodyCellClass}>
        <ActiveStatus active={user.is_active} />
      </td>
      <td className={bodyCellClass}>
        <PasswordStatus isSet={user.has_password} />
      </td>
      <td className={bodyCellClass}>
        <RowActions user={user} isSelf={isSelf} update={update} />
      </td>
    </tr>
  );
}
