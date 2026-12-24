import { useContext } from 'react';

import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { fill } from './drill';
import { NoteContext } from './drillContext';
import { FilterStripContext } from './useFilterNote';

/** The same layout keeps the cards in place when Back replaces Undo with a live filter action. */
export function DrillNote() {
  const { note, announcement, undo, close } = useContext(NoteContext);
  const strip = useContext(FilterStripContext);
  const shown = note ?? strip?.current;
  return (
    <>
      {/* Undo and clearing leave no note, so their sentence is read from here. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {shown && (
        <div
          role="status"
          data-drill-filter={shown.filter.name}
          data-drill-card={strip?.cardId}
          className="mb-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border border-seam-strong bg-panel py-2 ps-3 pe-2.5 text-control text-ink-2"
        >
          <Icon name="info" className="text-accent-text" />
          <span className="min-w-0 flex-1 wrap-anywhere max-phone:basis-[calc(100%-2rem)]">
            {fill(t('drill.note'), { filter: shown.filter.label, value: shown.value, card: shown.source })}
          </span>
          <button
            type="button"
            onClick={note ? undo : strip?.current?.clear}
            className="min-h-11 min-w-11 rounded-sm px-2 py-1 text-control font-medium text-accent-text transition-colors duration-150 ease-standard hover:bg-panel-2"
          >
            {t(note ? 'drill.undo' : 'browse.clear_filter')}
          </button>
          <IconButton className="min-h-11 min-w-11" label={t('drill.note_close')} onClick={close}>
            <Icon name="close" />
          </IconButton>
        </div>
      )}
    </>
  );
}
