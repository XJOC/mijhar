import { errorMessage } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';

interface FailedBoxProps {
  title: string;
  /** What is missing; the server's own words when left out. */
  text?: string;
  error?: unknown;
  onRetry: () => void;
}

/** A screen that could not be read: what failed, why, and a way to ask again. */
export function FailedBox({ title, text, error, onRetry }: FailedBoxProps) {
  return (
    <div role="alert" className="mt-4 flex flex-col items-start gap-2 rounded-md border border-seam bg-panel px-5 py-7">
      <h2 className="flex items-center gap-2 text-title font-semibold">
        <Icon name="warn" className="text-down" />
        {title}
      </h2>
      <p className="max-w-[60ch] text-control text-ink-2 text-pretty">{text ?? errorMessage(error)}</p>
      <Button onClick={onRetry}>
        <Icon name="refresh" />
        {t('action.retry')}
      </Button>
    </div>
  );
}
