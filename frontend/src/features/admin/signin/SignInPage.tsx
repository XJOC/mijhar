import type { SignInSettings } from '../../../api/types';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useSignIn } from '../adminQueries';
import { GoogleSettings } from './GoogleSettings';
import { SignInForm } from './SignInForm';

function currentMethod(settings: SignInSettings) {
  if (!settings.oidc_configured) return t('signin.local_only');
  if (settings.oidc_google) return settings.password_enabled ? t('signin.google_mixed') : t('signin.google_only');
  return settings.password_enabled ? t('signin.provider_mixed') : t('signin.provider_only');
}

function methodHint(settings: SignInSettings) {
  if (!settings.oidc_configured) return t('signin.oidc_off');
  if (!settings.password_enabled) return t('signin.only_active');
  if (!settings.provider_from_env) return t('signin.mixed_help');
  const [before, after] = t('signin.only_help').split('{setting}');
  return <>{before}<bdi dir="ltr" className="whitespace-nowrap font-mono text-mono-small">OIDC_ONLY=true</bdi>{after}</>;
}

function SignInStatus({ settings }: { settings: SignInSettings }) {
  return (
    <div role="note" className="flex flex-col gap-1 rounded-md border border-seam bg-panel-2 px-3 py-2.5">
      <p className="text-control font-semibold text-ink">{currentMethod(settings)}</p>
      <p className="max-w-[68ch] text-control text-ink-2 text-pretty">{methodHint(settings)}</p>
      {settings.oidc_google && settings.domains.length === 0 && (
        <p className="max-w-[68ch] text-control text-ink-2 text-pretty">{t('signin.google_unrestricted')}</p>
      )}
    </div>
  );
}

/** Settings › Sign-in: who may sign in with the identity provider, and whether a first sign-in makes the account. */
export function SignInPage() {
  const settings = useSignIn();
  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-headline font-semibold">{t('signin.title')}</h1>
        <p className="mt-0.5 text-control text-muted text-pretty">{t('signin.desc')}</p>
      </div>
      <QueryView query={settings} loading={<Skeleton lines={6} />}>
        {(data) => (
          <>
            <SignInStatus settings={data} />
            {data.provider_from_env ? (
              <p className="text-control text-muted">{t('signin.server_managed')}</p>
            ) : (
              <GoogleSettings settings={data} />
            )}
            <SignInForm settings={data} />
          </>
        )}
      </QueryView>
    </section>
  );
}
