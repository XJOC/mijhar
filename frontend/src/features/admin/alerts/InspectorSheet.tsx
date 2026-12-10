import { useEffect, type ReactNode } from 'react';

import { t } from '../../../i18n';

/** The inspector as a bottom sheet over the list, closed by Escape or a press on the scrim. */
export function InspectorSheet({ label = t('alert.inspector'), className = '', onClose, children }: { label?: string; className?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40">
      <button type="button" aria-label={t('alert.close')} tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default bg-scrim" />
      <div role="dialog" aria-modal="true" aria-label={label} className={`absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-auto rounded-t-sheet border border-seam-strong bg-panel ${className}`}>
        {children}
      </div>
    </div>
  );
}
