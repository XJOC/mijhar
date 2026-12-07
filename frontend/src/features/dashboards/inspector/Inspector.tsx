import { useEffect, useRef } from 'react';

import type { FilterValues, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { InspectorBody } from './InspectorBody';

interface InspectorProps {
  widget: Widget | null;
  filters: FilterValues;
  source: string;
  /** Only matters at 1240px and below, where the inspector is a bottom sheet. */
  sheetOpen: boolean;
  onCloseSheet: () => void;
}

/**
 * A 360px column beside the board; at 1240px and below a bottom sheet behind
 * a scrim, opened from a card's SQL button (DESIGN.md, Inspector).
 */
export function Inspector({ widget, filters, source, sheetOpen, onCloseSheet }: InspectorProps) {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!sheetOpen) {
      return undefined;
    }
    // Into the sheet on open, so keyboard users land where it appeared.
    panel.current?.focus({ preventScroll: true });
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseSheet();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [sheetOpen, onCloseSheet]);

  const sheet = sheetOpen ? 'max-sheet:translate-y-0' : 'max-sheet:invisible max-sheet:translate-y-[102%]';
  return (
    <>
      <div
        aria-hidden="true"
        onClick={onCloseSheet}
        className={`fixed inset-0 z-15 hidden bg-scrim transition-opacity duration-200 ease-standard max-sheet:block ${sheetOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <aside
        ref={panel}
        tabIndex={-1}
        aria-label={t('inspector.label')}
        className={`flex flex-col overflow-auto border-s border-seam bg-panel outline-none max-sheet:fixed max-sheet:inset-x-0 max-sheet:bottom-0 max-sheet:z-20 max-sheet:mx-auto max-sheet:h-[min(82vh,720px)] max-sheet:w-[min(640px,100%)] max-sheet:rounded-t-sheet max-sheet:border max-sheet:border-b-0 max-sheet:border-seam-strong max-sheet:transition-[translate,visibility] max-sheet:duration-240 max-sheet:ease-standard ${sheet}`}
      >
        <div aria-hidden="true" className="mx-auto mt-2 hidden h-1 w-9 shrink-0 rounded-hair bg-seam-strong max-sheet:block" />
        {widget === null ? (
          <p className="p-4 text-label text-muted">{t('inspector.pick')}</p>
        ) : (
          <InspectorBody key={widget.id} widget={widget} filters={filters} source={source} onClose={onCloseSheet} />
        )}
      </aside>
    </>
  );
}
