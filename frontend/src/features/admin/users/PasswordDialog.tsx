import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';

import { ApiError, apiSend } from '../../../api/client';
import type { User } from '../../../api/types';
import { t } from '../../../i18n';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { AlertBlock, COPY_PATH, PasswordField, PathIcon } from '../../auth/authUi';
import { generatePassword, passwordProblem } from '../../auth/passwordRules';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { trapTab } from './focusTrap';

interface PasswordDialogProps {
  user: User;
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const quietButtonClass =
  'inline-flex h-option items-center gap-1.5 rounded-sm px-2 text-label text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink';

/** Opens the dialog as a modal, keeps Tab inside it, and parks focus on the Save button while sending. */
function useModalDialog(pending: boolean) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element === null) {
      return;
    }
    element.showModal();
    const onKey = (event: KeyboardEvent) => trapTab(event, element);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  // The input goes read-only while sending; the button stays in the tab order, so focus rests there.
  useEffect(() => {
    if (pending) {
      saveButton.current?.focus();
    }
  }, [pending]);
  return { dialog, saveButton };
}

interface LabelActionsProps {
  generated: boolean;
  copied: boolean;
  pending: boolean;
  onGenerate: () => void;
  onCopy: () => void;
}

function LabelActions({ generated, copied, pending, onGenerate, onCopy }: LabelActionsProps) {
  return (
    <span className="flex items-center gap-1">
      {generated && (
        <button type="button" onClick={onCopy} className={quietButtonClass}>
          <PathIcon d={COPY_PATH} size={16} />
          {copied ? t('pwdialog.copied') : t('pwdialog.copy')}
        </button>
      )}
      <button type="button" aria-disabled={pending} onClick={() => !pending && onGenerate()} className={quietButtonClass}>
        {t('pwdialog.generate')}
      </button>
    </span>
  );
}

interface ButtonsProps {
  pending: boolean;
  failed: boolean;
  saveRef: RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
}

// Both keep their focus while the password is sent, so they are dimmed instead of disabled.
const WAITING = 'aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

function DialogButtons({ pending, failed, saveRef, onCancel }: ButtonsProps) {
  return (
    <div className="flex gap-2 max-phone:flex-col-reverse">
      <Button ref={saveRef} type="submit" variant="primary" aria-disabled={pending} aria-busy={pending} className={WAITING}>
        {pending ? t('pwdialog.saving') : failed ? t('pwdialog.retry') : t('pwdialog.save')}
      </Button>
      <Button aria-disabled={pending} onClick={() => !pending && onCancel()} className={WAITING}>
        {t('action.cancel')}
      </Button>
    </div>
  );
}

/** The typed or generated password, its checks, the save request and the copy button. */
function usePasswordDraft(user: User, onSaved: () => void) {
  const [password, setPassword] = useState('');
  const [generated, setGenerated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [checked, setChecked] = useState(false);
  const save = useAdminMutation(
    (value: string) => apiSend<never>('PUT', `/admin/users/${String(user.id)}/password`, { password: value }),
    [adminKeys.users],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) {
      return;
    }
    if (passwordProblem(password) !== undefined) {
      setChecked(true);
      const input = event.currentTarget.elements.namedItem('password');
      if (input instanceof HTMLInputElement) {
        input.focus();
      }
      return;
    }
    save.mutate(password, { onSuccess: onSaved });
  }

  const issue = passwordProblem(password);
  return {
    save,
    password,
    generated,
    copied,
    submit,
    error: checked && issue !== undefined ? t(issue === 'short' ? 'auth.pw_short' : 'auth.pw_long') : undefined,
    type: (value: string) => {
      setPassword(value);
      setGenerated(false);
    },
    generate: () => {
      setPassword(generatePassword());
      setGenerated(true);
      setCopied(false);
    },
    copy: async () => {
      try {
        await navigator.clipboard.writeText(password);
        setCopied(true);
      } catch {
        // Without clipboard access the revealed text can still be selected by hand.
        setCopied(false);
      }
    },
  };
}

/**
 * A modal form. While saving, Esc and Cancel do nothing, so a save the user
 * walked away from can never report success afterwards.
 */
export function PasswordDialog({ user, isSelf, onClose, onSaved }: PasswordDialogProps) {
  const draft = usePasswordDraft(user, onSaved);
  const { save } = draft;
  const { dialog, saveButton } = useModalDialog(save.isPending);
  const busy = save.error instanceof ApiError && save.error.code === 'server_busy';

  return (
    <dialog
      ref={dialog}
      aria-labelledby="password-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!save.isPending) {
          onClose();
        }
      }}
      className="m-auto w-full max-w-110 rounded-md border border-seam-strong bg-panel p-5.5 text-ink backdrop:backdrop-brightness-50 max-phone:mt-auto max-phone:mb-0 max-phone:max-w-none max-phone:rounded-t-sheet max-phone:rounded-b-none max-phone:px-4"
    >
      <form onSubmit={draft.submit} noValidate className="flex flex-col gap-4">
        <div>
          <h2 id="password-dialog-title" className="text-title font-semibold">
            {t('pwdialog.title')}
          </h2>
          <p className="text-label text-muted">
            {user.name} <span dir="ltr" className="font-mono text-mono-small">{user.email}</span>
          </p>
        </div>
        <PasswordField
          label={t('pwdialog.new')}
          name="password"
          autoComplete="new-password"
          value={draft.password}
          onChange={draft.type}
          hint={draft.generated ? t('pwdialog.generated_hint') : t('auth.pw_rule')}
          error={draft.error}
          showCount
          revealed={draft.generated}
          readOnly={save.isPending}
          labelAction={
            <LabelActions
              generated={draft.generated}
              copied={draft.copied}
              pending={save.isPending}
              onGenerate={draft.generate}
              onCopy={() => void draft.copy()}
            />
          }
        />
        <p className="flex items-start gap-2 text-label text-warn">
          <span className="mt-1">
            <Icon name="warn" size={16} />
          </span>
          <span className="text-pretty">{t(isSelf ? 'pwdialog.sessions_self' : 'pwdialog.sessions_other')}</span>
        </p>
        {save.isError && <AlertBlock title={busy ? t('pwdialog.busy') : t('pwdialog.failed')} />}
        <DialogButtons pending={save.isPending} failed={save.isError} saveRef={saveButton} onCancel={onClose} />
      </form>
    </dialog>
  );
}
