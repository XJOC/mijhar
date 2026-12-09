import { useCallback, useMemo, useState } from 'react';

import type { FilterValues } from '../../api/types';
import { t } from '../../i18n';
import { fill, isChosen, valuesAfterClick } from './drill';
import type { DrillNoteState, NoteApi, PickRequest } from './drillContext';

function holds(applied: FilterValues, note: DrillNoteState): boolean {
  const list = applied[note.filter.name] ?? [];
  return list.length === 1 && list[0] === note.value;
}

/**
 * The filter action of a click and the note it leaves under the filter bar:
 * what changed, one level of undo, and a sentence for screen readers when the
 * change leaves no note (undo, clearing).
 */
export function useFilterNote(applied: FilterValues, onChange: (values: FilterValues) => void) {
  const [note, setNote] = useState<DrillNoteState | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const filterBy = useCallback(
    ({ target, source }: PickRequest) => {
      if (target.filter === null) {
        return;
      }
      onChange(valuesAfterClick(target, applied));
      if (isChosen(target, applied)) {
        setNote(null);
        setAnnouncement(fill(t('drill.removed'), { filter: target.filter.label }));
      } else {
        setNote({ filter: target.filter, value: target.value, source, before: applied[target.filter.name] ?? [] });
        setAnnouncement('');
      }
    },
    [applied, onChange],
  );
  // The note stays only while the filter still holds the clicked value; any other change of it ends the note.
  const shown = note !== null && holds(applied, note) ? note : null;
  const noteApi = useMemo<NoteApi>(
    () => ({
      note: shown,
      announcement,
      undo() {
        if (shown !== null) {
          onChange({ ...applied, [shown.filter.name]: shown.before });
          setNote(null);
          setAnnouncement(fill(t('drill.undone'), { filter: shown.filter.label }));
        }
      },
      close: () => setNote(null),
    }),
    [shown, announcement, applied, onChange],
  );
  return { filterBy, noteApi };
}
