import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { t } from '../../i18n';

interface RunFailureProps {
  error: unknown;
  onRerun: () => void;
  /** Over SQL, "تشغيل" stands above and leads. */
  leads: boolean;
  /** It was run again and failed again: the button that left with the press comes back with the focus. */
  again?: boolean;
}

/** A failed run where the answer would stand: the reason, which carries its own next step, and the way to run again. */
export function RunFailure({ error, onRerun, leads, again = false }: RunFailureProps) {
  return (
    // A phone's stage starts low on the screen, so there it is said at the top.
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center max-phone:justify-start max-phone:py-5">
      <p className="max-w-[46ch] text-title font-semibold text-ink text-pretty">{errorMessage(error)}</p>
      <Button autoFocus={again} variant={leads ? 'primary' : 'secondary'} onClick={onRerun} className="mt-2">{t('builder.retry')}</Button>
    </div>
  );
}
