import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import { ApiError, apiSend } from '../../api/client';
import { codeMessage } from '../../api/errors';
import type { AuthMethods, Me, PasswordLogin } from '../../api/types';
import { t } from '../../i18n';
import { AlertBlock, AuthCard, AuthCardSkeleton, AuthPage, PasswordField, SuccessLine, TextField, authButtonClass, authSecondaryButtonClass } from './authUi';
import { LoginAlert, lockSeconds } from './LoginAlert';
import { oidcStartUrl, returnPath } from './loginUrls';
import { LOCK_FALLBACK_SECONDS } from './passwordRules';
import { useAuthMethods } from './useAuthMethods';
import { useAuthRequest } from './useAuthRequest';
import { ME_QUERY_KEY } from './useMe';

type Field = 'email' | 'password';

/** Everything the form does: blank checks, the request, the lock, and the way in. */
function useLogin(returnTo: string | null) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const request = useAuthRequest();
  const [form, setForm] = useState<PasswordLogin>({ email: '', password: '' });
  const [missing, setMissing] = useState<ReadonlySet<Field>>(new Set());
  const [signedIn, setSignedIn] = useState(false);
  const [lockedFor, setLockedFor] = useState<number | null>(null);

  useEffect(() => {
    if (signedIn) {
      void navigate(returnPath(returnTo) ?? '/', { replace: true });
    }
  }, [signedIn, returnTo, navigate]);

  const unlock = useCallback(() => setLockedFor(null), []);
  const update = (field: Field) => (value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setMissing((current) => new Set([...current].filter((name) => name !== field)));
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Enter does nothing while the button is locked or sending.
    if (lockedFor !== null || request.pending || signedIn) {
      return;
    }
    const blank = new Set<Field>();
    if (form.email.trim() === '') {
      blank.add('email');
    }
    if (form.password === '') {
      blank.add('password');
    }
    setMissing(blank);
    if (blank.size > 0) {
      return;
    }
    const me = await request.run(
      () => apiSend<Me>('POST', '/auth/password', { email: form.email.trim().toLowerCase(), password: form.password }),
      (error) => setLockedFor(lockSeconds(error, LOCK_FALLBACK_SECONDS)),
    );
    if (me !== undefined && me !== null) {
      queryClient.setQueryData(ME_QUERY_KEY, me);
      setSignedIn(true);
    }
  }

  return { form, missing, update, submit, request, signedIn, lockedFor, unlock };
}

interface LoginCardProps {
  methods: AuthMethods;
  returnTo: string | null;
  providerError: string | null;
}

function LoginCard({ methods, returnTo, providerError }: LoginCardProps) {
  const provider = methods.oidc && (
    <a href={oidcStartUrl(returnTo)} className={methods.password ? authSecondaryButtonClass : authButtonClass}>
      {t('login.oidc')}
    </a>
  );
  if (methods.password === false) {
    return (
      <AuthCard title={t('login.title')} subtitle={t('login.oidc_only')}>
        {providerError !== null && <AlertBlock title={codeMessage(providerError)} />}
        {provider}
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('login.title')} subtitle={t('login.sub')}>
      <PasswordForm returnTo={returnTo} providerError={providerError} />
      {methods.oidc && (
        <div className="flex items-center gap-3 text-label text-muted before:h-px before:flex-1 before:bg-seam after:h-px after:flex-1 after:bg-seam">
          {t('login.or')}
        </div>
      )}
      {provider}
    </AuthCard>
  );
}

function PasswordForm({ returnTo, providerError }: Omit<LoginCardProps, 'methods'>) {
  const login = useLogin(returnTo);
  const { request, lockedFor } = login;
  const busy = request.error instanceof ApiError && request.error.code === 'server_busy';
  const required = (field: Field) => (login.missing.has(field) ? t('form.required') : undefined);
  const disabled = lockedFor !== null || request.pending || login.signedIn;

  return (
    <form onSubmit={(event) => void login.submit(event)} noValidate className="flex flex-col gap-4">
      <TextField
        label={t('users.email')}
        type="email"
        latin
        name="email"
        autoComplete="username"
        value={login.form.email}
        onChange={login.update('email')}
        error={required('email')}
      />
      <PasswordField
        label={t('auth.password')}
        name="password"
        autoComplete="current-password"
        value={login.form.password}
        onChange={login.update('password')}
        error={required('password')}
      />
      <LoginAlert failure={request.error} lockedFor={lockedFor} providerError={providerError} onExpire={login.unlock} />
      {login.signedIn && <SuccessLine>{t('login.done')}</SuccessLine>}
      <button type="submit" aria-disabled={disabled} aria-busy={request.pending} className={authButtonClass}>
        {request.pending ? t('login.submitting') : busy ? t('auth.busy_retry') : t('login.submit')}
      </button>
    </form>
  );
}

export function LoginPage() {
  const methods = useAuthMethods();
  // A failed provider sign-in comes back as /login?error=<code>; an ended session as /login?return_to=<path>.
  const [searchParams] = useSearchParams();

  if (methods.isPending) {
    return (
      <AuthPage>
        <AuthCardSkeleton />
      </AuthPage>
    );
  }
  if (methods.isError) {
    return (
      <AuthPage>
        <AuthCard title={t('login.title')}>
          <AlertBlock title={t('auth.load_error')} hint={t('auth.load_error_hint')} />
          <button type="button" onClick={() => void methods.refetch()} className={authSecondaryButtonClass}>
            {t('action.retry')}
          </button>
        </AuthCard>
      </AuthPage>
    );
  }
  if (methods.data.setup) {
    return <Navigate to="/setup" replace />;
  }
  return (
    <AuthPage>
      <LoginCard methods={methods.data} returnTo={searchParams.get('return_to')} providerError={searchParams.get('error')} />
    </AuthPage>
  );
}
