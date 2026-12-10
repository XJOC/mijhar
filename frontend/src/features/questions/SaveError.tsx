import { ApiError } from '../../api/client';
import { RequestError } from '../../components/form';
import { t, type MessageKey } from '../../i18n';

/**
 * The server's refusal of a question's write. `conflict` has its own sentence here: the general one speaks of a
 * value another item uses.
 */
export function SaveError({ error, conflict }: { error: unknown; conflict: MessageKey }) {
  if (error instanceof ApiError && error.code === 'conflict') {
    return (
      <span role="alert" className="text-control text-down text-pretty">
        {t(conflict)}
      </span>
    );
  }
  return <RequestError error={error} />;
}
