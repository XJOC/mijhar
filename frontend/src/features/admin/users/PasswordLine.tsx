import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import type { User } from '../../../api/types';
import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import { SuccessLine } from '../../auth/authUi';
import { SettingLine } from '../SettingLine';

// Only an admin who opens it downloads the dialog.
const PasswordDialog = lazy(() => import('./PasswordDialog').then((module) => ({ default: module.PasswordDialog })));

/** Whether they have a password, the dialog that sets one, and the line that says what the save did. */
export function PasswordLine({ user, isSelf }: { user: User; isSelf: boolean }) {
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
    <SettingLine label={t('users.password')}>
      <span>{t(user.has_password ? 'users.password_set' : 'users.password_unset')}</span>
      <Button ref={opener} onClick={() => setOpen(true)}>
        {t(user.has_password ? 'users.change_password' : 'users.set_password')}
      </Button>
      {saved && <SuccessLine>{t(isSelf ? 'pwdialog.saved_self' : 'pwdialog.saved_other')}</SuccessLine>}
      {open && (
        <Suspense fallback={null}>
          <PasswordDialog
            user={user}
            isSelf={isSelf}
            onClose={() => setOpen(false)}
            onSaved={() => {
              setSaved(true);
              setOpen(false);
            }}
          />
        </Suspense>
      )}
    </SettingLine>
  );
}
