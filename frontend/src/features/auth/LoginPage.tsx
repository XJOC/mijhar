import { useSearchParams } from 'react-router';

import { API_BASE } from '../../api/client';
import { codeMessage } from '../../api/errors';
import { t } from '../../i18n';

export function LoginPage() {
  // A failed sign-in comes back here as /login?error=<code>.
  const [searchParams] = useSearchParams();
  const errorCode = searchParams.get('error');

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-6 rounded-lg border border-border bg-surface-raised p-8">
        <h1 className="text-2xl font-semibold">{t('app.name')}</h1>
        {errorCode !== null && (
          <p role="alert" className="text-center text-negative">
            {codeMessage(errorCode)}
          </p>
        )}
        {/* A full-page navigation, not fetch: the OIDC flow redirects through the provider. */}
        <a
          href={`${API_BASE}/auth/oidc/start`}
          className="w-full rounded bg-accent px-4 py-2 text-center text-on-accent"
        >
          {t('auth.login')}
        </a>
      </div>
    </main>
  );
}
