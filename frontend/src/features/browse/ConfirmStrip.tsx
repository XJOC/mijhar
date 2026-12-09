import { useEffect, useRef } from 'react';

import { Button } from '../../components/Button';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';

interface ConfirmStripProps {
  question: string;
  detail: string;
  /** The coral button that goes through with it; left out when the strip only explains why it cannot. */
  confirmLabel?: string;
  /** "حسناً" for a strip that only explains; "إلغاء" otherwise. */
  dismissLabel?: string;
  pending?: boolean;
  error?: unknown;
  onConfirm?: () => void;
  onDismiss: () => void;
}

/**
 * An irreversible change asks inside the page, on the raised panel under what
 * it would remove, with what else stops. Focus starts on the safe button.
 */
export function ConfirmStrip({ question, detail, confirmLabel, dismissLabel = t('action.cancel'), pending = false, error, onConfirm, onDismiss }: ConfirmStripProps) {
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => dismiss.current?.focus(), []);
  return (
    <div role="group" aria-label={question} className="rounded-md border border-seam-strong bg-panel-2 px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-60 flex-1 text-control text-ink">
          {question}
          <small className="block text-label text-muted">{detail}</small>
        </p>
        {confirmLabel !== undefined && onConfirm !== undefined && (
          <Button variant="danger" disabled={pending} onClick={onConfirm}>
            {pending ? t('form.saving') : confirmLabel}
          </Button>
        )}
        <Button ref={dismiss} disabled={pending} onClick={onDismiss}>
          {dismissLabel}
        </Button>
        <RequestError error={error} />
      </div>
    </div>
  );
}
