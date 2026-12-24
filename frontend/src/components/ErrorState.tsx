import { Link } from 'react-router';

import { ApiError } from '../api/client';
import { canRetry, errorMessage } from '../api/errors';
import { t } from '../i18n';
import { Button, buttonClass } from './Button';
import { ShowColumnButton } from './ShowColumnButton';

export const RECOVERY_ACTION =
  'h-auto! min-h-control max-w-full whitespace-normal! wrap-anywhere text-center max-phone:min-h-11 max-phone:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11';

interface ErrorStateProps {
  error: unknown;
  onRetry: () => void;
}

/** The way out when what was asked for is not there, where a retry would get the same answer. */
function HomeLink() {
  return (
    <div>
      <Link to="/" className={`${buttonClass()} ${RECOVERY_ACTION} no-underline`}>
        {t('action.home')}
      </Link>
    </div>
  );
}

/** A page or a thing that does not exist, with the way back home. */
export function NotFound({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-3 py-6">
      <div className="flex items-center gap-2">
        <ShowColumnButton />
        <p className="text-control text-ink-2 text-pretty">{message}</p>
      </div>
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
      <p className="text-control text-ink-2 text-pretty">{message}</p>
      {missing && <HomeLink />}
      {canRetry(error) && (
        <div>
          <Button className={RECOVERY_ACTION} onClick={onRetry}>{t('action.retry')}</Button>
        </div>
      )}
    </div>
  );
}
