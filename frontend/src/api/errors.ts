import { isMessageKey, t } from '../i18n';
import { ApiError } from './client';

/** The single place that turns a failed request into text for the user. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    // fetch rejects only when no response arrived at all.
    return t('errors.network');
  }
  return codeMessage(error.code);
}

/** Text for an error code from the server. A code with no translation is never shown as it is. */
export function codeMessage(code: string | null): string {
  if (code !== null) {
    const key = `errors.${code}`;
    if (isMessageKey(key)) {
      return t(key);
    }
  }
  return t('errors.unknown');
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
