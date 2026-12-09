import { useEffect, useRef, type KeyboardEvent } from 'react';

import { Button, buttonClass } from '../../components/Button';
import { t } from '../../i18n';

interface RevokeConfirmProps {
  pending: boolean;
  /** The last request failed: the link still works, and saying so is the first thing to read. */
  failed: boolean;
  onConfirm: () => void;
  onUndo: () => void;
}

/**
 * The question inside the row, in the share panel and in the Admin list alike.
 * Focus lands on "تراجع", never on the button that revokes; Escape asks nothing
 * further and leaves the row as it was.
 */
export function RevokeConfirm({ pending, failed, onConfirm, onUndo }: RevokeConfirmProps) {
  const undo = useRef<HTMLButtonElement>(null);
  useEffect(() => undo.current?.focus(), []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      // Stopped here so a popover around the row does not also close.
      event.stopPropagation();
      onUndo();
    }
  }

  return (
    <div role="group" aria-label={t('share.revoke_group')} onKeyDown={onKeyDown} className="flex flex-col gap-2.5 rounded-md border border-seam-strong bg-bg p-3 text-label text-ink-2">
      <p className="text-pretty">
        <b className="font-semibold text-ink">{t('share.revoke_title')}</b> {t('share.revoke_text')}
      </p>
      {failed && (
        <p role="alert" className="text-down">
          {t('share.revoke_failed')}
        </p>
      )}
      <div className="flex flex-wrap gap-2 max-phone:flex-col-reverse">
        <Button variant="danger" disabled={pending} onClick={onConfirm} className="max-phone:h-11">
          {t('share.revoke')}
        </Button>
        <button ref={undo} type="button" disabled={pending} onClick={onUndo} className={`${buttonClass()} max-phone:h-11`}>
          {t('share.revoke_undo')}
        </button>
      </div>
    </div>
  );
}
