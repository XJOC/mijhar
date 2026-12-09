import { ApiError } from '../../api/client';
import { codeMessage } from '../../api/errors';
import { t } from '../../i18n';

// The codes a visitor can act on or understand. Any other failure is one sentence: a public page names no cause,
// because a cause such as a missing table would tell a stranger how the data is built.
const VISITOR_CODES: ReadonlySet<string> = new Set(['rate_limited', 'server_busy', 'public_link_not_found']);

export function publicErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code !== null && VISITOR_CODES.has(error.code)) {
    return codeMessage(error.code);
  }
  return t('public.card_failed');
}

/** The link is gone: revoked, never made, or its dashboard deleted. The server answers all three alike. */
export function isDeadLink(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
