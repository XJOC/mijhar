import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useSignIn } from '../adminQueries';
import { SignInForm } from './SignInForm';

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
            {!data.oidc_configured && (
              <p role="note" className="max-w-[60ch] rounded-md border border-seam bg-panel-2 px-3 py-2 text-control text-ink-2 text-pretty">
                {t('signin.oidc_off')}
              </p>
            )}
            <SignInForm settings={data} />
          </>
        )}
      </QueryView>
    </section>
  );
}
