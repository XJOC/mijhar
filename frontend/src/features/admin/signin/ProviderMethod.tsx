import { useEffect, useRef, useState } from 'react';

import type { SignInSettings } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { t } from '../../../i18n';
import { oidcStartUrl } from '../../auth/loginUrls';
import { useAdminMutation } from '../adminQueries';
import { LineNote, Locked, SettingLine } from '../SettingLine';
import { GoogleClientForm } from './GoogleClientForm';
import { googleQueries, saveGoogle } from './googleInput';

/** Whether an identity provider is connected, and the way to connect Google from here. */
export function ProviderMethod({ settings }: { settings: SignInSettings }) {
  return (
    <SettingLine label={t(settings.oidc_google || !settings.provider_from_env ? 'signin.google_title' : 'signin.provider')}>
      {settings.provider_from_env ? (
        <>
          <span>{t('signin.connected')}</span>
          <Locked>{t('signin.server_managed')}</Locked>
        </>
      ) : (
        <GoogleMethod settings={settings} />
      )}
    </SettingLine>
  );
}

function GoogleMethod({ settings }: { settings: SignInSettings }) {
  const connected = settings.oidc_configured;
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  /** The form was left: its button is there again, and takes the focus back. */
  const [left, setLeft] = useState(false);
  const state = useRef<HTMLSpanElement>(null);
  const trial = useRef<HTMLAnchorElement>(null);
  const disconnect = useAdminMutation(() => saveGoogle({ action: 'disconnect' }), googleQueries);
  // Trying what was just saved is the next step.
  useEffect(() => {
    if (saved) {
      trial.current?.focus();
    }
  }, [saved]);

  if (editing) {
    return (
      <GoogleClientForm
        callback={settings.callback_url} replacing={connected}
        onCancel={() => { setEditing(false); setLeft(true); }}
        onSaved={() => { setEditing(false); setSaved(true); }}
      />
    );
  }
  const open = () => { setSaved(false); setEditing(true); };
  // A change needs another sure way in: passwords that are on, and one of the admin's own.
  const locked = !settings.password_enabled ? 'signin.only_help_local' : settings.has_password ? null : 'signin.need_password';
  return (
    <>
      <span ref={state} role="status" tabIndex={-1} className={saved ? 'text-up' : ''}>
        {t(!connected ? 'signin.not_connected' : saved ? 'signin.client_saved' : 'signin.connected')}
      </span>
      {!connected && (
        <>
          <Button variant="primary" autoFocus={left} onClick={open}>{t('signin.connect')}</Button>
          <LineNote>{t('signin.oidc_off')}</LineNote>
        </>
      )}
      {connected && (
        <a ref={trial} href={oidcStartUrl('/settings/sign-in')} className={`${buttonClass(saved ? 'primary' : 'secondary')} no-underline`}>{t('signin.verify')}</a>
      )}
      {connected && locked !== null && <Locked>{t(locked)}</Locked>}
      {connected && locked === null && (
        <>
          <Button autoFocus={left} onClick={open}>{t('signin.replace')}</Button>
          <ConfirmAction
            label={t('signin.disconnect')} question={t('signin.disconnect_question')} confirmLabel={t('signin.disconnect')}
            pending={disconnect.isPending} error={disconnect.error}
            // The question goes with its answer, so the focus moves to what is so now.
            onConfirm={() => disconnect.mutate(undefined, { onSuccess: () => { setSaved(false); setLeft(false); state.current?.focus(); } })}
          />
        </>
      )}
    </>
  );
}
