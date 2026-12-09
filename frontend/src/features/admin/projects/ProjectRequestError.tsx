import { ApiError } from '../../../api/client';
import { RequestError } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';

/** A missing or changed `SECRET_KEY` is the admin's to fix, so these say what to do, not only what failed. */
const SECRET_KEY_ACTIONS: Record<string, MessageKey> = {
  secret_key_missing: 'projects.secret_key_missing',
  secret_key_mismatch: 'projects.secret_key_mismatch',
};

/** The answer of a failed project request; every other failure goes through the shared message table. */
export function ProjectRequestError({ error }: { error: unknown }) {
  const action = error instanceof ApiError && error.code !== null ? SECRET_KEY_ACTIONS[error.code] : undefined;
  if (action === undefined) {
    return <RequestError error={error} />;
  }
  return (
    <span role="alert" className="text-control text-down">
      {t(action)}
    </span>
  );
}
