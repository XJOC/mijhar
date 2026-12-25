// Changing one's own password: who is offered it and where each refusal is said.

import { ApiError, apiSend } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { AuthMethods, Me } from '../../api/types';
import { plural, t } from '../../i18n';
import { LOCK_FALLBACK_SECONDS, minutesLeft, passwordProblem } from './passwordRules';

export function mayChangePassword(user: Pick<Me, 'has_password'>, methods: Pick<AuthMethods, 'password'> | undefined): boolean {
  return user.has_password === true && methods?.password === true;
}

export function changePassword(current: string, password: string) {
  return apiSend<never>('PUT', '/me/password', { current, password });
}

export interface PasswordErrors {
  current?: string;
  password?: string;
  /** About the request as a whole. */
  form?: string;
}

/** What stops the request before it is sent. */
export function passwordFieldErrors(current: string, password: string): PasswordErrors {
  const errors: PasswordErrors = {};
  if (current === '') errors.current = t('account.password_current_missing');
  const problem = passwordProblem(password);
  if (problem !== undefined) errors.password = t(problem === 'short' ? 'auth.pw_short' : 'auth.pw_long');
  return errors;
}

/** The server's refusal, at the field it is about. */
export function passwordRefusal(error: unknown): PasswordErrors {
  if (error === null || error === undefined) return {};
  if (!(error instanceof ApiError)) return { form: errorMessage(error) };
  if (error.code === 'wrong_password') return { current: t('errors.wrong_password') };
  if (error.status === 429) {
    const minutes = minutesLeft(error.retryAfterSeconds ?? LOCK_FALLBACK_SECONDS);
    return { form: t('account.password_locked').replace('{wait}', plural('login.minutes', minutes, String(minutes))) };
  }
  if (error.code === 'conflict') return { form: t('account.password_conflict') };
  return { form: errorMessage(error) };
}
