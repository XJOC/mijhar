import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useLocation } from 'react-router';

import type { BoardLink, DashboardFilter, FilterValues, Widget } from '../../api/types';
import { t } from '../../i18n';
import { boardEntry } from './boardReturn';
import { drillTarget, fill, isChosen, valuesAfterClick } from './drill';
import { BoardReturnContext, type DrillNoteState, type NoteApi, type PickRequest } from './drillContext';

type FilterClick = Pick<PickRequest, 'cardId' | 'target' | 'source'>;
type CurrentFilter = Omit<DrillNoteState, 'before'> & { clear: () => void; dismiss: () => void };
type FilterStrip = { cardId: number; current?: CurrentFilter };

export const FilterStripContext = createContext<FilterStrip | null>(null);

function holds(applied: FilterValues, note: DrillNoteState): boolean {
  const list = applied[note.filter.name] ?? [];
  return list.length === 1 && list[0] === note.value;
}

/** The return entry can clear a live selection, but it cannot undo an earlier edit. */
function useReturnedFilter(
  { dashboardId, widgets, links, filters, applied }: NoteProps, filterBy: (click: FilterClick) => void,
): FilterStrip | null {
  const client = useQueryClient();
  const { key, state } = useLocation();
  const mark = useContext(BoardReturnContext);
  if (!mark) return null;
  const entry = boardEntry(client, dashboardId, key, state);
  if (!entry || entry === 'expired' || entry.side !== 'source' || entry.jump.mark !== mark) return null;
  const position = entry.jump.position;
  const link = links.get(mark.cardId);
  if (position?.filter !== mark.column || link?.column !== mark.column || link.dashboard_id !== entry.jump.destinationId) return null;
  const card = widgets?.find(({ id }) => id === mark.cardId);
  const target = drillTarget(mark.column, mark.value, filters);
  if (!card || !target?.filter || !isChosen(target, applied)) return null;
  const source = card.title;
  return {
    cardId: card.id,
    current: {
      filter: target.filter, value: target.value, source,
      clear: () => filterBy({ cardId: card.id, target, source }),
      dismiss() {
        position.filter = undefined;
      },
    },
  };
}

type NoteProps = {
  dashboardId: number;
  widgets: readonly Widget[] | undefined;
  links: ReadonlyMap<number, BoardLink>;
  filters: readonly DashboardFilter[];
  applied: FilterValues;
  onChange: (values: FilterValues) => void;
};

export function useFilterNote(props: NoteProps) {
  const { applied, onChange } = props;
  const [note, setNote] = useState<(DrillNoteState & { cardId: number }) | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const filterBy = useCallback(
    ({ cardId, target, source }: FilterClick) => {
      if (target.filter === null) return;
      setDismissed(true);
      onChange(valuesAfterClick(target, applied));
      if (isChosen(target, applied)) {
        setNote(null);
        setAnnouncement(fill(t('drill.removed'), { filter: target.filter.label }));
      } else {
        setNote({ cardId, filter: target.filter, value: target.value, source, before: applied[target.filter.name] ?? [] });
        setAnnouncement('');
      }
    },
    [applied, onChange],
  );
  const returned = useReturnedFilter(props, filterBy);
  const shown = note !== null && holds(applied, note) ? note : null;
  const strip = shown ? { cardId: shown.cardId } : dismissed ? null : returned;
  const dismiss = strip?.current?.dismiss;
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
      close() {
        dismiss?.();
        setDismissed(true);
        setNote(null);
      },
    }),
    [shown, announcement, applied, onChange, dismiss],
  );
  return { filterBy, noteApi, strip };
}
