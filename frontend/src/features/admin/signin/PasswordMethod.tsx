import { useRef, type ReactNode } from 'react';

import type { SignInSettings } from '../../../api/types';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { t } from '../../../i18n';
import { useAdminMutation } from '../adminQueries';
import { LineNote, SettingLine } from '../SettingLine';
import { googleQueries, saveGoogle } from './googleInput';

/** What turning passwords on or off waits for. While they are the only way in, there is nothing to say. */
function note({ oidc_configured, password_enabled, provider_from_env, google_verified }: SignInSettings): ReactNode {
  if (!oidc_configured) return null;
  if (!provider_from_env) return password_enabled ? t(google_verified ? 'signin.verified' : 'signin.verify_help') : null;
  if (!password_enabled) return t('signin.only_active');
  const [before, after] = t('signin.only_help').split('{setting}');
  return <>{before}<bdi dir="ltr" className="whitespace-nowrap font-mono text-mono-small">OIDC_ONLY=true</bdi>{after}</>;
}

/** Whether people sign in with a password. It can be turned off once an admin has come in through Google. */
export function PasswordMethod({ settings }: { settings: SignInSettings }) {
  const state = useRef<HTMLSpanElement>(null);
  const on = settings.password_enabled;
  const turn = useAdminMutation(() => saveGoogle({ action: on ? 'require_google' : 'allow_password' }), googleQueries);
  const label = t(on ? 'signin.require_google' : 'signin.allow_password');
  const said = note(settings);
  return (
    <SettingLine label={t('signin.password')}>
      <span ref={state} role="status" tabIndex={-1}>{t(on ? 'signin.on' : 'signin.off')}</span>
      {settings.oidc_configured && !settings.provider_from_env && (settings.google_verified || !on) && (
        <ConfirmAction
          // The other way asks its own question, from the start.
          key={String(on)}
          danger={on}
          label={label} question={t(on ? 'signin.require_question' : 'signin.allow_question')} confirmLabel={label}
          pending={turn.isPending} error={turn.error}
          // The question goes with its answer, so the focus moves to what is so now.
          onConfirm={() => turn.mutate(undefined, { onSuccess: () => state.current?.focus() })}
        />
      )}
      {said !== null && <LineNote>{said}</LineNote>}
    </SettingLine>
  );
}
