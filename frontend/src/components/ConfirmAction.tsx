import { useState } from 'react';

import { t } from '../i18n';
import { Button } from './Button';
import { RequestError } from './form';

interface ConfirmActionProps {
  /** The button that starts the action, such as "Delete". */
  label: string;
  /** What will happen, shown with the confirm and cancel buttons. */
  question: string;
  /** The button that answers yes. Defaults to "Yes, delete". */
  confirmLabel?: string;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
}

/** A destructive action asked twice inside the page, never with window.confirm. */
export function ConfirmAction({
  label,
  question,
  confirmLabel = t('action.confirm_delete'),
  pending,
  error,
  onConfirm,
}: ConfirmActionProps) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="danger" onClick={() => setAsking(true)}>
          {label}
        </Button>
        <RequestError error={error} />
      </div>
    );
  }
  return (
    <div role="group" className="flex flex-wrap items-center gap-2 rounded-md border border-down-line p-2">
      <span className="text-control text-ink">{question}</span>
      <Button variant="danger" disabled={pending} onClick={onConfirm}>
        {confirmLabel}
      </Button>
      <Button disabled={pending} onClick={() => setAsking(false)}>
        {t('action.cancel')}
      </Button>
      <RequestError error={error} />
    </div>
  );
}
