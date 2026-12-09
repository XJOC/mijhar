import { useCallback, useMemo, useState, type ReactNode } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { t } from '../../i18n';
import { fill, isChosen, valuesAfterClick } from './drill';
import { DrillContext, NoteContext, type DrillApi, type DrillNoteState, type NoteApi, type PickRequest } from './drillContext';
import { MarkMenu } from './MarkMenu';

interface DrillProviderProps {
  filters: readonly DashboardFilter[];
  /** The values in the address. */
  applied: FilterValues;
  /** Writes the values to the address as one new history entry. */
  onChange: (values: FilterValues) => void;
  children: ReactNode;
}

function holds(applied: FilterValues, note: DrillNoteState): boolean {
  const list = applied[note.filter.name] ?? [];
  return list.length === 1 && list[0] === note.value;
}

/**
 * Makes the dashboard's filters the target of the cards' marks. A mouse click
 * runs at once; a touch opens a one-item menu. The same value twice clears
 * the filter. Nothing here runs a query: the filter changes and the cards that
 * use it run as for any filter change.
 */
export function DrillProvider({ filters, applied, onChange, children }: DrillProviderProps) {
  const [note, setNote] = useState<DrillNoteState | null>(null);
  const [menu, setMenu] = useState<PickRequest | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const run = useCallback(
    ({ target, source }: PickRequest) => {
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
  const pick = useCallback((request: PickRequest) => (request.point.touch ? setMenu(request) : run(request)), [run]);
  const closeMenu = useCallback(() => setMenu(null), []);

  const drill = useMemo<DrillApi>(() => ({ filters, applied, pick }), [filters, applied, pick]);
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

  return (
    <DrillContext value={drill}>
      <NoteContext value={noteApi}>{children}</NoteContext>
      {menu !== null && (
        <MarkMenu
          request={menu}
          applied={applied}
          onClose={closeMenu}
          onChoose={() => {
            closeMenu();
            run(menu);
            menu.returnTo?.focus();
          }}
        />
      )}
    </DrillContext>
  );
}
