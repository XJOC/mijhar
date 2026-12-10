import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';

import { ApiError, apiSend } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { Me, SetupRequest } from '../../api/types';
import { Icon } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { isBlank, isEmail } from '../admin/validate';
import { AlertBlock, AuthCard, AuthCardSkeleton, AuthPage, PasswordField, TextField, authButtonClass, authSecondaryButtonClass } from './authUi';
import { passwordProblem } from './passwordRules';
import { useAuthMethods } from './useAuthMethods';
import { useAuthRequest } from './useAuthRequest';
import { ME_QUERY_KEY } from './useMe';

const REDIRECT_MS = 1600;

type Field = 'email' | 'name' | 'password';

const FIELD_ORDER: readonly Field[] = ['email', 'name', 'password'];

function fieldErrors(form: SetupRequest): Partial<Record<Field, MessageKey>> {
  const errors: Partial<Record<Field, MessageKey>> = {};
  if (!isEmail(form.email.trim())) {
    errors.email = 'users.email_invalid';
  }
  if (isBlank(form.name)) {
    errors.name = 'setup.name_required';
  }
  const problem = passwordProblem(form.password);
  if (problem !== undefined) {
    errors.password = problem === 'short' ? 'auth.pw_short' : 'auth.pw_long';
  }
  return errors;
}

function AlreadyDone() {
  return (
    <AuthCard title={t('setup.already')} subtitle={t('setup.already_sub')}>
      <Link to="/login" className={authSecondaryButtonClass}>
        {t('setup.to_login')}
      </Link>
    </AuthCard>
  );
}

function Created() {
  return (
    <AuthCard title={t('setup.done_title')} subtitle={t('setup.done_sub')}>
      <div role="status" className="flex flex-col gap-3">
        <span className="grid size-field place-items-center rounded-full border border-seam-strong text-up">
          <Icon name="check" size={18} />
        </span>
        <p className="rounded-md border border-seam bg-bg p-3 text-label text-ink-2 text-pretty">{t('setup.next')}</p>
      </div>
    </AuthCard>
  );
}

/** Everything the form does: checks, the request, the redirect after success. */
function useSetup() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const request = useAuthRequest();
  const [form, setForm] = useState<SetupRequest>({ email: '', name: '', password: '' });
  const [touched, setTouched] = useState<ReadonlySet<Field>>(new Set());
  const [created, setCreated] = useState(false);

  useEffect(() => {
    if (!created) {
      return;
    }
    const timer = window.setTimeout(() => void navigate('/', { replace: true }), REDIRECT_MS);
    return () => window.clearTimeout(timer);
  }, [created, navigate]);

  const errors = fieldErrors(form);
  const shown = (field: Field): string | undefined => {
    const key = errors[field];
    return key !== undefined && touched.has(field) ? t(key) : undefined;
  };
  const update = (field: Field) => (value: string) => setForm((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.pending) {
      return;
    }
    setTouched(new Set(FIELD_ORDER));
    const firstInvalid = FIELD_ORDER.find((field) => errors[field] !== undefined);
    if (firstInvalid !== undefined) {
      // The password too: its length errors are as blocking as the others.
      const input = event.currentTarget.elements.namedItem(firstInvalid);
      if (input instanceof HTMLInputElement) {
        input.focus();
      }
      return;
    }
    const body: SetupRequest = { email: form.email.trim().toLowerCase(), name: form.name.trim(), password: form.password };
    const me = await request.run(() => apiSend<Me>('POST', '/auth/setup', body));
    if (me !== undefined && me !== null) {
      queryClient.setQueryData(ME_QUERY_KEY, me);
      setCreated(true);
    }
  }

  const touch = (field: Field) => setTouched((current) => new Set([...current, field]));
  return { form, shown, update, touch, submit, request, created };
}

function SetupForm({ setup }: { setup: ReturnType<typeof useSetup> }) {
  const { form, request } = setup;
  const busy = request.error instanceof ApiError && request.error.code === 'server_busy';
  return (
    <AuthCard title={t('setup.title')} subtitle={t('setup.sub')}>
      <form onSubmit={(event) => void setup.submit(event)} noValidate className="flex flex-col gap-4">
        <TextField
          label={t('users.email')}
          type="email"
          latin
          name="email"
          autoComplete="username"
          value={form.email}
          onChange={setup.update('email')}
          error={setup.shown('email')}
          onBlur={() => setup.touch('email')}
        />
        <TextField
          label={t('users.name')}
          name="name"
          autoComplete="name"
          value={form.name}
          onChange={setup.update('name')}
          hint={t('setup.name_hint')}
          error={setup.shown('name')}
          onBlur={() => setup.touch('name')}
        />
        <PasswordField
          label={t('auth.password')}
          name="password"
          autoComplete="new-password"
          value={form.password}
          onChange={setup.update('password')}
          hint={`${t('auth.pw_rule')} ${t('setup.pw_help')}`}
          error={setup.shown('password')}
          onBlur={() => setup.touch('password')}
          showCount
        />
        {request.error !== null && (
          <AlertBlock title={busy ? t('auth.busy') : errorMessage(request.error)} hint={busy ? t('auth.busy_hint') : undefined} />
        )}
        <button type="submit" aria-disabled={request.pending} aria-busy={request.pending} className={authButtonClass}>
          {request.pending ? t('setup.submitting') : busy ? t('auth.busy_retry') : t('setup.submit')}
        </button>
      </form>
    </AuthCard>
  );
}

export function SetupPage() {
  const methods = useAuthMethods();
  const setup = useSetup();
  // 404 from the server also means "already done": setup closed while the form was open.
  const gone = setup.request.error instanceof ApiError && setup.request.error.status === 404;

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
        <AuthCard title={t('setup.title')}>
          <AlertBlock title={t('auth.load_error')} hint={t('auth.load_error_hint')} />
          <button type="button" onClick={() => void methods.refetch()} className={authSecondaryButtonClass}>
            {t('action.retry')}
          </button>
        </AuthCard>
      </AuthPage>
    );
  }
  if (setup.created) {
    return (
      <AuthPage>
        <Created />
      </AuthPage>
    );
  }
  return <AuthPage>{!methods.data.setup || gone ? <AlreadyDone /> : <SetupForm setup={setup} />}</AuthPage>;
}
