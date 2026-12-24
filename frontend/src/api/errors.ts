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

/**
 * The text for a request that only reads. It saves nothing, so its `conflict`
 * is a card, question or list that changed while it was read, never a value in
 * use.
 */
export function readErrorMessage(error: unknown): string {
  return error instanceof ApiError && error.code === 'conflict' ? t('state.changed') : errorMessage(error);
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/**
 * The user may not open this: on a card, its project is one they have no grant
 * on (PROJECT_PLAN.md section 6). The page closes on it, so a 403 that names
 * another reason does not count: `edit_locked` and `sql_not_allowed` turn down
 * one change and leave what the user reads theirs to read.
 */
export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && (error.code === null || error.code === 'forbidden');
}

/**
 * Statuses where sending the same request again gets the same answer: the
 * thing is missing or not allowed, or the request itself is wrong (the guard's
 * `blocked` queries, bad filters and `invalid_input` are all 422). Going by
 * status covers codes the server adds later. 409 is left out on purpose: a
 * conflict such as `project_inactive` clears once someone changes the state.
 */
const FINAL_STATUSES: ReadonlySet<number> = new Set([400, 401, 403, 404, 422]);

/** Whether a retry button can help. Network failures and 5xx can pass on their own. */
export function canRetry(error: unknown): boolean {
  return !(error instanceof ApiError && FINAL_STATUSES.has(error.status));
}
