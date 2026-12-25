import { ApiError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import { t, type MessageKey } from '../../../i18n';

/** A missing or changed `SECRET_KEY` is the admin's to fix, so these say what to do, not only what failed. */
const SECRET_KEY_ACTIONS: Record<string, MessageKey> = {
  secret_key_missing: 'projects.secret_key_missing',
  secret_key_mismatch: 'projects.secret_key_mismatch',
};

/** What stopped a connection, by where its address comes from: the fields on the screen, or a variable on the server. */
const CONNECTION_ACTIONS: Record<'screen' | 'env', Record<string, MessageKey>> = {
  screen: { source_unavailable: 'projects.check_address', source_not_configured: 'projects.password_missing_hint' },
  env: { source_unavailable: 'projects.check_variable', source_not_configured: 'projects.variable_missing' },
};

function actionText(error: unknown, actions: Record<string, MessageKey>): string {
  const action = error instanceof ApiError && error.code !== null ? actions[error.code] : undefined;
  return action === undefined ? errorMessage(error) : t(action);
}

/** Why a connection test failed, said to the one who can put it right. */
export function testFailure(error: unknown, fromScreen: boolean): string {
  return actionText(error, { ...SECRET_KEY_ACTIONS, ...CONNECTION_ACTIONS[fromScreen ? 'screen' : 'env'] });
}

/** The answer of a failed project request; every failure the admin cannot act on goes through the shared message table. */
export function ProjectRequestError({ error }: { error: unknown }) {
  if (error === null || error === undefined) {
    return null;
  }
  return (
    <span role="alert" className="text-control text-down">
      {actionText(error, SECRET_KEY_ACTIONS)}
    </span>
  );
}
