import { Link } from 'react-router';

import { ApiError } from '../api/client';
import { canRetry, errorMessage } from '../api/errors';
import { t } from '../i18n';
import { Button, buttonClass } from './Button';

interface ErrorStateProps {
  error: unknown;
  onRetry: () => void;
}

/** The machine code of a failed request, shown beside the Arabic cause so support can trace it. */
export function ErrorCode({ error }: { error: unknown }) {
  if (!(error instanceof ApiError) || error.code === null) {
    return null;
  }
  return (
    <span className="mt-1 block text-label-small text-muted">
      {t('state.error_code')} <span dir="ltr" className="font-mono">{error.code}</span>
    </span>
  );
}

/** The way out when what was asked for is not there, where a retry would get the same answer. */
function HomeLink() {
  return (
    <div>
      <Link to="/" className={`${buttonClass()} no-underline`}>
        {t('action.home')}
      </Link>
    </div>
  );
}

/** A page or a thing that does not exist, with the way back home. */
export function NotFound({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-3 py-6">
      <p className="text-control text-ink-2 text-pretty">{message}</p>
      <HomeLink />
    </div>
  );
}

export function ErrorState({ error, onRetry }: ErrorStateProps) {
  const missing = error instanceof ApiError && error.status === 404;
  // The shared `not_found` text asks for a refresh, which here would get the same answer.
  const message = missing && error.code === 'not_found' ? t('state.not_found') : errorMessage(error);
  return (
    <div role="alert" className="flex flex-col gap-3 py-4">
      <p className="text-control text-ink-2 text-pretty">
        {message}
        <ErrorCode error={error} />
      </p>
      {missing && <HomeLink />}
      {canRetry(error) && (
        <div>
          <Button onClick={onRetry}>{t('action.retry')}</Button>
        </div>
      )}
    </div>
  );
}
