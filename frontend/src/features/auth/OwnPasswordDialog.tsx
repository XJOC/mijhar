import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { AlertBlock, PasswordField } from './authUi';
import { changePassword, passwordFieldErrors, passwordRefusal, type PasswordErrors } from './ownPassword';

/** The toast says what happened to the other devices, which takes a moment to read. */
const DONE_SECONDS = 8;

/** The typed pair, its checks and the request. */
function useChange(done: () => void) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [checked, setChecked] = useState<PasswordErrors>({});
  const save = useMutation({
    mutationFn: () => changePassword(current, password),
    onSuccess: () => {
      showToast({ text: t('account.password_changed') }, DONE_SECONDS);
      done();
    },
  });

  function submit() {
    if (save.isPending) return;
    const problems = passwordFieldErrors(current, password);
    setChecked(problems);
    save.reset();
    if (Object.keys(problems).length === 0) save.mutate();
  }

  // Typing again takes back what was said about the last try.
  function type(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      setChecked({});
      if (!save.isPending) save.reset();
    };
  }

  const errors: PasswordErrors = { ...passwordRefusal(save.error), ...checked };
  return { current, password, typeCurrent: type(setCurrent), typePassword: type(setPassword), errors, submit, pending: save.isPending };
}

export function OwnPasswordDialog({ onClose }: { onClose: () => void }) {
  const change = useChange(onClose);
  const { errors, pending } = change;
  const fields = useRef<HTMLDivElement>(null);

  // The person goes on from the first field that was marked.
  const { current: currentError, password: passwordError } = errors;
  useEffect(() => {
    if (currentError !== undefined || passwordError !== undefined) {
      fields.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
    }
  }, [currentError, passwordError]);

  return (
    <Dialog
      title={t('account.password')}
      busy={pending}
      onClose={onClose}
      onSubmit={change.submit}
      actions={
        <>
          <Button disabled={pending} onClick={onClose}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? t('pwdialog.saving') : t('account.password_submit')}
          </Button>
        </>
      }
    >
      <div ref={fields} className="flex flex-col gap-2.5">
        <PasswordField
          label={t('account.password_current')}
          autoComplete="current-password"
          value={change.current}
          onChange={change.typeCurrent}
          error={errors.current}
          readOnly={pending}
        />
        <PasswordField
          label={t('pwdialog.new')}
          autoComplete="new-password"
          value={change.password}
          onChange={change.typePassword}
          hint={t('auth.pw_rule')}
          error={errors.password}
          readOnly={pending}
        />
      </div>
      <p className="text-label text-muted text-pretty">{t('pwdialog.sessions_self')}</p>
      {errors.form !== undefined && <AlertBlock title={errors.form} />}
    </Dialog>
  );
}
