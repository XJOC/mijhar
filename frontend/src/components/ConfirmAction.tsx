import { useState } from 'react';

import { t } from '../i18n';
import { Button, WAITING } from './Button';
import { RequestError } from './form';

interface ConfirmActionProps {
  /** The button that starts the action, such as "Delete". */
  label: string;
  /** What will happen, shown with the confirm and cancel buttons. */
  question: string;
  /** The button that answers yes. Defaults to "Yes, delete". */
  confirmLabel?: string;
  /** False for what takes nothing away, which the colour of a deletion would misreport. */
  danger?: boolean;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
}

/** An action asked twice inside the page, never with window.confirm. */
export function ConfirmAction({
  label,
  question,
  confirmLabel = t('action.confirm_delete'),
  danger = true,
  pending,
  error,
  onConfirm,
}: ConfirmActionProps) {
  const [asking, setAsking] = useState(false);
  /** The question was left: the button is there again, and the focus goes back to it. */
  const [left, setLeft] = useState(false);
  const variant = danger ? 'danger' : 'secondary';

  if (!asking) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={variant} autoFocus={left} onClick={() => setAsking(true)}>
          {label}
        </Button>
        <RequestError error={error} />
      </div>
    );
  }
  return (
    <div role="group" className={`flex flex-wrap items-center gap-2 rounded-md border p-2 ${danger ? 'border-down-line' : 'border-seam-strong'}`}>
      <span className="text-control text-ink">{question}</span>
      <Button variant={variant} aria-disabled={pending} className={WAITING} onClick={() => !pending && onConfirm()}>
        {confirmLabel}
      </Button>
      {/* The question takes the place of the button that was pressed, so the focus moves to its safe answer. */}
      <Button
        autoFocus
        disabled={pending}
        onClick={() => {
          setLeft(true);
          setAsking(false);
        }}
      >
        {t('action.cancel')}
      </Button>
      <RequestError error={error} />
    </div>
  );
}
