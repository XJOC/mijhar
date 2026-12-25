import { useState } from 'react';

import type { SignInSettings } from '../../../api/types';
import { Button, WAITING } from '../../../components/Button';
import { Field, Form, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import { SuccessLine } from '../../auth/authUi';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { Locked, SettingLine } from '../SettingLine';
import { domainsError, parseDomains, saveSignIn } from './signInInput';

/** The domains that are let in, or that every account is. */
function InForce({ domains }: { domains: readonly string[] }) {
  if (domains.length === 0) {
    return <span>{t('signin.any_email')}</span>;
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {domains.map((domain) => (
        <li key={domain} dir="ltr" className="rounded-xs bg-panel-2 px-2 py-0.5 font-mono text-mono-small text-ink-2">{domain}</li>
      ))}
    </ul>
  );
}

/** Why the list cannot be changed from here now, if it cannot. */
function lockedBy(settings: SignInSettings): MessageKey | null {
  if (settings.domains_from_env) return 'signin.domains_env';
  // With Google as the only way in, a list that leaves the admin out would shut them out for good.
  const onlyGoogle = !settings.provider_from_env && !settings.password_enabled;
  return onlyGoogle && !settings.google_verified ? 'signin.domains_verify' : null;
}

function DomainsForm({ settings, onCancel, onSaved }: { settings: SignInSettings; onCancel: () => void; onSaved: () => void }) {
  const [text, setText] = useState(settings.domains.join('\n'));
  const [error, setError] = useState<MessageKey>();
  const save = useAdminMutation(saveSignIn, [adminKeys.signIn]);
  const typed = parseDomains(text);

  function submit() {
    const wrong = domainsError(typed, settings.auto_create);
    setError(wrong);
    if (wrong === undefined) {
      save.mutate({ auto_create: settings.auto_create, domains: typed }, { onSuccess: onSaved });
    }
  }

  return (
    <div className="basis-full pt-1.5 pb-2">
      <Form
        onSubmit={submit} submitLabel={t('action.save')} pending={save.isPending} error={save.error}
        actions={<Button aria-disabled={save.isPending} className={WAITING} onClick={() => !save.isPending && onCancel()}>{t('action.cancel')}</Button>}
      >
        <Field
          label={t('signin.domains_label')} error={error}
          hint={t(typed.length === 0 && settings.domains.length > 0 ? 'signin.domains_none' : 'signin.domains_hint')}
        >
          {(props) => (
            <textarea
              {...props} autoFocus dir="ltr" rows={4} spellCheck={false} autoCapitalize="none" autoComplete="off"
              readOnly={save.isPending} value={text}
              onChange={(event) => { setText(event.target.value); setError(undefined); }}
              className={`${inputClass} font-mono text-mono-small`}
            />
          )}
        </Field>
      </Form>
    </div>
  );
}

/** Whose email the provider's sign-in lets in, and the list written over in its place. */
export function AllowedEmail({ settings }: { settings: SignInSettings }) {
  const [editing, setEditing] = useState(false);
  /** The form was left, saved or not: its button is there again, and takes the focus back. */
  const [left, setLeft] = useState<'saved' | 'as it was' | null>(null);
  const locked = lockedBy(settings);
  const leave = (how: 'saved' | 'as it was') => { setEditing(false); setLeft(how); };
  return (
    <SettingLine label={t('signin.domains_title')}>
      {editing ? <DomainsForm settings={settings} onCancel={() => leave('as it was')} onSaved={() => leave('saved')} /> : (
        <>
          <InForce domains={settings.domains} />
          {locked !== null ? <Locked>{t(locked)}</Locked> : (
            <Button autoFocus={left !== null} onClick={() => setEditing(true)}>
              {t(settings.domains.length === 0 ? 'signin.set_domains' : 'signin.change_domains')}
            </Button>
          )}
          {left === 'saved' && <SuccessLine>{t('signin.saved')}</SuccessLine>}
        </>
      )}
    </SettingLine>
  );
}
