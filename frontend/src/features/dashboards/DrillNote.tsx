import { useContext } from 'react';

import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { fill } from './drill';
import { NoteContext } from './drillContext';

/**
 * One line under the filter bar after a click set a filter, drawn as the tab
 * notice is: what changed, from which card, and one level of undo. It stays
 * until the filter changes another way or it is closed; no timer.
 */
export function DrillNote() {
  const { note, announcement, undo, close } = useContext(NoteContext);
  return (
    <>
      {/* Undo and clearing leave no note, so their sentence is read from here. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {note !== null && (
        <div
          role="status"
          className="mb-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border border-seam-strong bg-panel py-2 ps-3 pe-2.5 text-control text-ink-2"
        >
          <Icon name="info" className="text-accent-text" />
          <span className="min-w-0 flex-1 max-phone:basis-[calc(100%-2rem)]">
            {fill(t('drill.note'), { filter: note.filter.label, value: note.value, card: note.source })}
          </span>
          <button
            type="button"
            onClick={undo}
            className="rounded-sm px-2 py-1 text-control font-medium text-accent-text transition-colors duration-150 ease-standard hover:bg-panel-2"
          >
            {t('drill.undo')}
          </button>
          <IconButton label={t('drill.note_close')} onClick={close}>
            <Icon name="close" />
          </IconButton>
        </div>
      )}
    </>
  );
}
