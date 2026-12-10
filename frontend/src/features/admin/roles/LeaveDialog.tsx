import { useEffect, useId, useRef } from 'react';

import { Button } from '../../../components/Button';
import { t } from '../../../i18n';

/** "تجاهل التعديلات؟" before a draft is left; Escape and the safe button both stay. */
export function LeaveDialog({ onLeave, onStay }: { onLeave: () => void; onStay: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
    stay.current?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onStay();
      }}
      className="m-auto w-full max-w-90 rounded-md border border-seam-strong bg-panel p-0 text-ink backdrop:backdrop-brightness-50 max-phone:mt-auto max-phone:mb-0 max-phone:max-w-none max-phone:rounded-t-sheet max-phone:rounded-b-none"
    >
      <p id={titleId} className="px-4 py-3.5 text-control text-pretty">
        {t('roles.discard_question')}
      </p>
      <div className="flex items-center justify-between gap-2 border-t border-seam px-4 py-2.5">
        <Button variant="danger" className="max-phone:h-11" onClick={onLeave}>
          {t('roles.discard')}
        </Button>
        <Button ref={stay} className="max-phone:h-11" onClick={onStay}>
          {t('roles.stay')}
        </Button>
      </div>
    </dialog>
  );
}
