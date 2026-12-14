import { useState } from 'react';

import type { GooglePolicyAction, SignInSettings } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { t } from '../../../i18n';
import { oidcStartUrl } from '../../auth/loginUrls';
import { AdminSection } from '../AdminPage';
import { useAdminMutation } from '../adminQueries';
import { GoogleClientForm } from './GoogleClientForm';
import { googleQueries, saveGoogle } from './googleInput';

const changes = {
  require_google: ['signin.require_google', 'signin.require_question'],
  allow_password: ['signin.allow_password', 'signin.allow_question'],
  disconnect: ['signin.disconnect', 'signin.disconnect_question'],
} as const;

function PolicyAction({ action }: { action: GooglePolicyAction }) {
  const save = useAdminMutation(() => saveGoogle({ action }), googleQueries);
  const [label, question] = changes[action];
  return (
    <ConfirmAction label={t(label)} question={t(question)} confirmLabel={t(label)}
      onConfirm={() => save.mutate(undefined)} pending={save.isPending} error={save.error} />
  );
}

function VerifyGoogle({ verified }: { verified: boolean }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="max-w-[68ch] text-control text-ink-2">{verified ? t('signin.verified') : t('signin.verify_help')}</p>
      <div className="flex flex-wrap items-center gap-2">
        {verified && <PolicyAction action="require_google" />}
        <a href={oidcStartUrl('/settings/sign-in')} className={buttonClass(verified ? 'secondary' : 'primary')}>
          {verified ? t('signin.verify_again') : t('signin.verify')}
        </a>
      </div>
    </div>
  );
}

export function GoogleSettings({ settings }: { settings: SignInSettings }) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const connected = settings.oidc_configured;
  const canEdit = settings.password_enabled && (!connected || settings.has_password);
  const edit = () => { setEditing(true); setSaved(false); };
  const finish = () => { setEditing(false); setSaved(true); };
  return (
    <AdminSection title={t('signin.google_title')}>
      {editing && canEdit ? (
        <GoogleClientForm callback={settings.callback_url} onCancel={() => setEditing(false)} onSaved={finish} />
      ) : (
        <>
          {saved && connected && settings.password_enabled && <p role="status" className="text-control text-up">{t('signin.client_saved')}</p>}
          {connected && settings.password_enabled && <VerifyGoogle verified={settings.google_verified} />}
          {!settings.password_enabled && (
            <>
              <p className="text-control text-ink-2">{t('signin.only_help_local')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <a href={oidcStartUrl('/settings/sign-in')} className={buttonClass()}>{t('signin.verify_again')}</a>
                <PolicyAction action="allow_password" />
              </div>
            </>
          )}
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={edit}>{connected ? t('signin.replace') : t('signin.connect')}</Button>
              {connected && <PolicyAction action="disconnect" />}
            </div>
          )}
          {connected && settings.password_enabled && !settings.has_password && (
            <p className="text-label-small text-muted">{t('signin.need_password')}</p>
          )}
        </>
      )}
    </AdminSection>
  );
}
