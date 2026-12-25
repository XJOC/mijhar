import { useEffect, useRef, useState, type RefObject } from 'react';

import { Button, WAITING } from '../../../components/Button';
import { Field, Form, inputClass } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { useCopy } from '../../../components/useCopy';
import { t, type MessageKey } from '../../../i18n';
import { ShareIcon } from '../../public/shareIcons';
import { useAdminMutation } from '../adminQueries';
import type { FieldErrors } from '../validate';
import { clientErrors, googleQueries, saveGoogle } from './googleInput';

/** The address Google sends people back to, whole and ready to copy. */
function Callback({ url }: { url: string }) {
  const { state, copy } = useCopy(url);
  const copied = state === 'copied';
  return (
    <>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <bdi dir="ltr" className="min-w-0 rounded-sm bg-panel-2 px-2.5 py-2 font-mono text-mono-small select-all">{url}</bdi>
        <Button onClick={() => void copy()}>
          {copied ? <Icon name="check" /> : <ShareIcon name="copy" />}
          {t(copied ? 'share.copied' : 'signin.copy_address')}
        </Button>
      </p>
      <p role="status" className={state === 'failed' ? 'mt-1 text-label text-down' : 'sr-only'}>
        {state === 'copied' && t('share.copied')}
        {state === 'failed' && t('share.copy_failed')}
      </p>
    </>
  );
}

interface SecretInputProps {
  input: RefObject<HTMLInputElement | null>;
  label: MessageKey;
  type: 'text' | 'password';
  error: MessageKey | undefined;
  pending: boolean;
  onChange: () => void;
}

function ClientInput({ input, label, type, error, pending, onChange }: SecretInputProps) {
  return (
    <Field label={t(label)} error={error}>
      {(props) => (
        <input
          {...props} ref={input} dir="ltr" type={type} autoComplete={type === 'password' ? 'new-password' : 'off'} spellCheck={false}
          readOnly={pending} onChange={onChange} className={`${inputClass} rtl:text-end`}
        />
      )}
    </Field>
  );
}

interface GoogleClientFormProps {
  callback: string;
  /** There is one already, which the new one takes the place of. */
  replacing: boolean;
  onCancel: () => void;
  onSaved: () => void;
}

/** What to do at Google and here, in the order it is done. */
export function GoogleClientForm({ callback, replacing, onCancel, onSaved }: GoogleClientFormProps) {
  // Read the fields inside the mutation. Credentials never become query-cache variables.
  const id = useRef<HTMLInputElement>(null);
  const secret = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<FieldErrors<'id' | 'secret'>>({});
  const typed = () => ({ id: id.current?.value.trim() ?? '', secret: secret.current?.value.trim() ?? '' });
  const save = useAdminMutation(() => {
    const client = typed();
    return saveGoogle({ action: 'connect', client_id: client.id, client_secret: client.secret });
  }, googleQueries);
  // The button that opened the steps is gone, so the focus goes to them.
  const steps = useRef<HTMLDivElement>(null);
  useEffect(() => steps.current?.focus(), []);

  function submit() {
    save.reset();
    const wrong = clientErrors(typed());
    setErrors(wrong);
    if (Object.keys(wrong).length === 0) {
      save.mutate(undefined, { onSuccess: onSaved });
    }
  }

  return (
    <div ref={steps} tabIndex={-1} role="group" aria-label={t('signin.connect')} className="basis-full pt-1.5 pb-2 outline-none">
      <Form
        onSubmit={submit} submitLabel={t(replacing ? 'action.save' : 'signin.connect')} pending={save.isPending} error={save.error}
        actions={<Button aria-disabled={save.isPending} className={WAITING} onClick={() => !save.isPending && onCancel()}>{t('action.cancel')}</Button>}
      >
        <ol className="flex list-decimal flex-col gap-4 ps-5 marker:font-semibold marker:text-ink-2">
          <li>{t('signin.step_client')}</li>
          <li>
            {t('signin.callback')}
            <Callback url={callback} />
          </li>
          <li>
            {t('signin.step_fields')}
            <div className="mt-1.5 grid gap-3 phone:grid-cols-2">
              <ClientInput input={id} label="signin.client_id" type="text" error={errors.id} pending={save.isPending} onChange={() => setErrors({ ...errors, id: undefined })} />
              <ClientInput input={secret} label="signin.client_secret" type="password" error={errors.secret} pending={save.isPending} onChange={() => setErrors({ ...errors, secret: undefined })} />
            </div>
            <p className="mt-1.5 text-label text-muted">{t('signin.secret_help')}</p>
          </li>
        </ol>
      </Form>
    </div>
  );
}
