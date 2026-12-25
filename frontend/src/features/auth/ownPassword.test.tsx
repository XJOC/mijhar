import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import type { Me } from '../../api/types';
import { plural, t } from '../../i18n';
import { mayChangePassword, passwordFieldErrors, passwordRefusal } from './ownPassword';
import { PasswordMenuItem } from './PasswordMenuItem';

const user: Me = { id: 1, email: 'a@example.com', name: '', role: 'viewer', has_password: true };

function menu(me: Me, password: boolean): string {
  const client = new QueryClient();
  client.setQueryData(['auth', 'methods'], { setup: false, oidc: true, password });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <PasswordMenuItem user={me} onOpen={() => undefined} />
    </QueryClientProvider>,
  );
}

describe('who is offered it', () => {
  test('someone with a password, while passwords sign people in', () => {
    expect(menu(user, true)).toContain(t('account.password'));
    expect(menu(user, false)).toBe('');
    expect(menu({ ...user, has_password: false }, true)).toBe('');
    expect(mayChangePassword(user, undefined)).toBe(false);
  });
});

describe('where each problem is said', () => {
  test('the length is checked before sending', () => {
    expect(passwordFieldErrors('', 'short')).toEqual({ current: t('account.password_current_missing'), password: t('auth.pw_short') });
    expect(passwordFieldErrors('old', 'x'.repeat(129))).toEqual({ password: t('auth.pw_long') });
    expect(passwordFieldErrors('old', 'long enough 1')).toEqual({});
  });

  test('a wrong current password is said at its field', () => {
    expect(passwordRefusal(new ApiError(422, 'wrong_password'))).toEqual({ current: t('errors.wrong_password') });
  });

  test('too many attempts say when to try again', () => {
    const wait = plural('login.minutes', 3, '3');
    expect(passwordRefusal(new ApiError(429, 'too_many_attempts', 150))).toEqual({ form: t('account.password_locked').replace('{wait}', wait) });
  });

  test('a conflict is said in plain words', () => {
    expect(passwordRefusal(new ApiError(409, 'conflict'))).toEqual({ form: t('account.password_conflict') });
    expect(passwordRefusal(null)).toEqual({});
  });
});
