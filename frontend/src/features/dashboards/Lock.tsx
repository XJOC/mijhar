import { useId, useRef, type ReactNode } from 'react';

import { buttonClass } from '../../components/Button';
import { Icon } from '../../components/icons';
import { FLOATING } from '../../components/menu';
import { t } from '../../i18n';
import { useMenuFollowsButton } from './menuPlacement';

// A lock is never silent and never only a missing button: a lock glyph and one sentence stand where the control
// would be (docs/design/roles.md, Locks). The sentences come from what the server says is locked.

/** The sentence in the page, for something locked as a whole. */
export function LockLine({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`flex items-start gap-2.25 rounded-md border border-seam-strong bg-panel px-3 py-2.25 text-control text-ink-2 text-pretty ${className}`}>
      <Icon name="lock" className="mt-1" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

interface LockButtonProps {
  reason: string;
  /** The button's name when it shows the lock alone. */
  label?: string;
  className: string;
  /** The action's word after the lock; the button then reads as unavailable. */
  children?: ReactNode;
}

/**
 * A locked control: the lock where the button was, and its sentence when pressed. The panel is a native popover,
 * so a card's clipping cannot cut it and the browser closes it on Escape and on a click outside.
 */
export function LockButton({ reason, label, className, children }: LockButtonProps) {
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(button, panel);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-disabled={children === undefined ? undefined : true}
        popoverTarget={panelId}
        className={className}
      >
        <Icon name="lock" size={16} />
        {children}
      </button>
      <div
        ref={panel}
        id={panelId}
        popover="auto"
        role="dialog"
        aria-label={t('lock.title')}
        className={`fixed inset-auto m-0 w-72 max-w-[calc(100vw-16px)] ${FLOATING} p-3.5 text-start text-control font-normal text-ink-2`}
      >
        <p className="text-pretty">{reason}</p>
        <div className="mt-2.5 flex justify-end">
          <button type="button" popoverTarget={panelId} popoverTargetAction="hide" className={buttonClass()}>
            {t('lock.ok')}
          </button>
        </div>
      </div>
    </>
  );
}
