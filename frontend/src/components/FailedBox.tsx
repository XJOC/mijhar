import { canRetry, errorMessage } from '../api/errors';
import { t } from '../i18n';
import { Button } from './Button';
import { Icon } from './icons';

interface FailedBoxProps {
  title: string;
  /** What is missing; the server's own words when left out. */
  text?: string;
  error?: unknown;
  onRetry: () => void;
}

/** A page's content that could not be read, on the sheet it would have stood on: what failed, why, and a way to ask again. */
export function FailedBox({ title, text, error, onRetry }: FailedBoxProps) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-sheet bg-panel px-5 py-7 max-phone:px-4">
      <h2 className="flex items-center gap-2 text-title font-semibold">
        <Icon name="warn" className="text-down" />
        {title}
      </h2>
      <p className="max-w-[60ch] text-control text-ink-2 text-pretty">{text ?? errorMessage(error)}</p>
      {canRetry(error) && (
        <Button className="mt-1" onClick={onRetry}>{t('action.retry')}</Button>
      )}
    </div>
  );
}
