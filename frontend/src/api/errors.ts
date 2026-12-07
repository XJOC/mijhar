import { isMessageKey, t } from '../i18n';
import { ApiError } from './client';

/** The single place that turns a failed request into text for the user. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    // fetch rejects only when no response arrived at all.
    return t('errors.network');
  }
  if (error.code !== null) {
    const key = `errors.${error.code}`;
    if (isMessageKey(key)) {
      return t(key);
    }
  }
  return t('errors.unknown');
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
