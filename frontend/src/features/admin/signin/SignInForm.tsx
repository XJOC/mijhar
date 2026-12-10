import { useState } from 'react';

import { apiSend } from '../../../api/client';
import type { SignInSettings, SignInUpdate } from '../../../api/types';
import { Checkbox, Field, Form, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import { AdminSection } from '../AdminPage';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { SuccessLine } from '../../auth/authUi';
import { draftOf, parseDomains, toUpdate, validateSignIn, type SignInDraft } from './signInInput';

/** The list the server's settings file sets: shown, never edited here. */
function EnvDomains({ domains }: { domains: readonly string[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label font-medium text-ink-2">{t('signin.domains_env_label')}</span>
      <ul dir="ltr" className="flex flex-wrap gap-1.5 text-start">
        {domains.map((domain) => (
          <li key={domain} className="rounded-sm border border-seam bg-panel-2 px-2 py-0.5 font-mono text-mono-small text-ink-2">
            {domain}
          </li>
        ))}
      </ul>
      <p className="max-w-[60ch] text-label-small text-muted text-pretty">{t('signin.domains_env')}</p>
    </div>
  );
}

interface DomainsProps {
  settings: SignInSettings;
  draft: SignInDraft;
  error: MessageKey | undefined;
  onChange: (text: string) => void;
}

function Domains({ settings, draft, error, onChange }: DomainsProps) {
  if (settings.domains_from_env) {
    return <EnvDomains domains={settings.domains} />;
  }
  return (
    <Field label={t('signin.domains_label')} hint={t('signin.domains_hint')} error={error}>
      {(props) => (
        <textarea
          {...props}
          dir="ltr"
          rows={5}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          value={draft.text}
          onChange={(event) => onChange(event.target.value)}
          className={`${inputClass} text-start font-mono text-mono-small`}
        />
      )}
    </Field>
  );
}

interface AutoCreateProps {
  checked: boolean;
  /** No domain would be left to bound it, so it cannot be turned on. */
  noDomains: boolean;
  onChange: (checked: boolean) => void;
}

function AutoCreate({ checked, noDomains, onChange }: AutoCreateProps) {
  return (
    <>
      <Checkbox label={t('signin.auto_label')} checked={checked} disabled={!checked && noDomains} onChange={onChange} />
      <p className="max-w-[60ch] text-label-small text-muted text-pretty">{t('signin.auto_hint')}</p>
      {noDomains && (
        <p role="note" className="text-label-small text-ink-2">
          {t('signin.needs_domains')}
        </p>
      )}
    </>
  );
}

/** The two settings of Settings › Sign-in, saved together. */
export function SignInForm({ settings }: { settings: SignInSettings }) {
  const [draft, setDraft] = useState<SignInDraft>(() => draftOf(settings));
  const [saved, setSaved] = useState(false);
  // The domains' mistakes wait for a first save, so typing "exa" is not scolded.
  const [tried, setTried] = useState(false);
  const save = useAdminMutation((body: SignInUpdate) => apiSend<SignInSettings>('PUT', '/admin/sign-in', body), [adminKeys.signIn]);
  const errors = validateSignIn(draft, settings);
  const edit = (next: SignInDraft) => {
    setDraft(next);
    setSaved(false);
  };
  const noDomains = (settings.domains_from_env ? settings.domains : parseDomains(draft.text)).length === 0;

  function submit() {
    setTried(true);
    const body = toUpdate(draft, settings);
    if (body === null) {
      return;
    }
    save.mutate(body, {
      onSuccess: (answer) => {
        if (answer !== null) {
          // What the server kept: sorted, lowercase, each once.
          setDraft(draftOf(answer));
        }
        setSaved(true);
      },
    });
  }

  return (
    <Form onSubmit={submit} submitLabel={t('action.save')} pending={save.isPending} error={save.error}>
      <AdminSection title={t('signin.domains_title')}>
        <Domains settings={settings} draft={draft} error={tried ? errors.domains : undefined} onChange={(text) => edit({ ...draft, text })} />
      </AdminSection>
      <AdminSection title={t('signin.auto_title')}>
        <AutoCreate checked={draft.autoCreate} noDomains={noDomains} onChange={(autoCreate) => edit({ ...draft, autoCreate })} />
      </AdminSection>
      {saved && <SuccessLine>{t('signin.saved')}</SuccessLine>}
    </Form>
  );
}
