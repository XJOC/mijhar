import { canRetry, errorMessage } from '../api/errors';
import { t } from '../i18n';

interface ErrorStateProps {
  error: unknown;
  onRetry: () => void;
}

export function ErrorState({ error, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 py-4">
      <span className="text-negative">{errorMessage(error)}</span>
      {canRetry(error) && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-border bg-surface-raised px-3 py-1 text-sm"
        >
          {t('action.retry')}
        </button>
      )}
    </div>
  );
}
