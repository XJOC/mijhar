import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { t } from '../../i18n';

/** A failed run where the answer would stand: the reason, the next step and the way to run again, in one place. */
export function RunFailure({ error, onRerun }: { error: unknown; onRerun: () => void }) {
  return (
    // A phone's stage starts low on the screen, so there it is said at the top.
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center max-phone:justify-start max-phone:py-5">
      <p className="max-w-[46ch] text-title font-semibold text-ink text-pretty">{errorMessage(error)}</p>
      <p className="max-w-[46ch] text-control text-ink-2 text-pretty">{t('builder.error_next')}</p>
      <Button variant="primary" onClick={onRerun} className="mt-2 max-phone:h-11">{t('builder.retry')}</Button>
    </div>
  );
}
