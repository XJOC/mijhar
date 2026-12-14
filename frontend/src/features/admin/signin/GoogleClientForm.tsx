import { useRef, useState } from 'react';

import { Button } from '../../../components/Button';
import { Field, Form, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { useAdminMutation } from '../adminQueries';
import { googleQueries, saveGoogle, validClientField } from './googleInput';

interface Props {
  callback: string;
  onCancel: () => void;
  onSaved: () => void;
}

export function GoogleClientForm({ callback, onCancel, onSaved }: Props) {
  // Read the fields inside the mutation. Credentials never become query-cache variables.
  const id = useRef<HTMLInputElement>(null);
  const secret = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const save = useAdminMutation(() => {
    const client_id = id.current?.value.trim() ?? '';
    const client_secret = secret.current?.value.trim() ?? '';
    return saveGoogle({ action: 'connect', client_id, client_secret });
  }, googleQueries);

  function submit() {
    save.reset();
    if (!validClientField(id.current?.value.trim() ?? '') || !validClientField(secret.current?.value.trim() ?? '')) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    save.mutate(undefined, { onSuccess: onSaved });
  }

  return (
    <Form onSubmit={submit} submitLabel={t('signin.save_google')} pending={save.isPending} error={save.error}
      actions={<Button disabled={save.isPending} onClick={onCancel}>{t('action.cancel')}</Button>}>
      <p className="max-w-[68ch] text-control text-ink-2">{t('signin.client_help')}</p>
      <Field label={t('signin.callback')}>
        {(props) => <textarea {...props} rows={2} className={`${inputClass} resize-none font-mono text-mono-small`}
          dir="ltr" value={callback} readOnly onFocus={(e) => e.currentTarget.select()} />}
      </Field>
      <Field label={t('signin.client_id')}>
        {(props) => <input {...props} ref={id} dir="ltr" className={inputClass} autoComplete="off" spellCheck={false}
          disabled={save.isPending} onChange={() => setInvalid(false)} />}
      </Field>
      <Field label={t('signin.client_secret')} hint={t('signin.secret_help')}>
        {(props) => <input {...props} ref={secret} dir="ltr" type="password" className={inputClass} autoComplete="new-password"
          disabled={save.isPending} onChange={() => setInvalid(false)} />}
      </Field>
      {invalid && <span role="alert" className="text-control text-down">{t('signin.client_invalid')}</span>}
    </Form>
  );
}
