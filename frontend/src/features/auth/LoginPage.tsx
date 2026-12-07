import { useSearchParams } from 'react-router';

import { codeMessage } from '../../api/errors';
import { buttonClass } from '../../components/Button';
import { t } from '../../i18n';
import { BrandGlyph } from '../workspace/BrandMark';
import { oidcStartUrl } from './loginUrls';

export function LoginPage() {
  // A failed sign-in comes back here as /login?error=<code>; an ended session as /login?return_to=<path>.
  const [searchParams] = useSearchParams();
  const errorCode = searchParams.get('error');
  const returnTo = searchParams.get('return_to');

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <div className="flex w-full max-w-sm flex-col gap-5 rounded-md border border-seam bg-panel p-6">
        <h1 className="flex items-center gap-2.5 text-headline font-semibold">
          <BrandGlyph size={28} />
          {t('app.name')}
        </h1>
        {errorCode !== null && (
          <p role="alert" className="text-control text-down text-pretty">
            {codeMessage(errorCode)}
          </p>
        )}
        {/* A full-page navigation, not fetch: the OIDC flow redirects through the provider. */}
        <a href={oidcStartUrl(returnTo)} className={`${buttonClass('primary')} h-9 w-full no-underline`}>
          {t('auth.login')}
        </a>
      </div>
      <p className="text-label text-muted">{t('workspace.credit')}</p>
    </main>
  );
}
