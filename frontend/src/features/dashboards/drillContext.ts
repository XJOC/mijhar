import { createContext, useContext, useMemo, useState } from 'react';

import type { DashboardFilter, FilterValues, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { columnTargets, fill, isChosen, isLit, pointOf, type MarkTarget, type Point } from './drill';

/** What a click asks of the dashboard: one value for one filter, said by one card. */
export interface PickRequest {
  target: MarkTarget;
  /** The card's title, for the note. */
  source: string;
  point: Point;
  /** The card's figure for the value, shown over a touch menu's actions. */
  figure: string | null;
  /** Where focus returns when the menu closes. */
  returnTo: HTMLElement | null;
}

export interface DrillApi {
  filters: readonly DashboardFilter[];
  applied: FilterValues;
  pick: (request: PickRequest) => void;
}

/** Without a provider (the card editor's preview) no filter exists, so no mark is clickable. */
export const DrillContext = createContext<DrillApi>({ filters: [], applied: {}, pick: () => undefined });

/** The filter a click set, for the note under the filter bar. */
export interface DrillNoteState {
  filter: DashboardFilter;
  value: string;
  /** The card whose mark was clicked. */
  source: string;
  /** What the filter held before the click: one level of undo. */
  before: string[];
}

export interface NoteApi {
  /** The note while the filter still holds the clicked value; any other change of it ends the note. */
  note: DrillNoteState | null;
  /** A sentence for screen readers when the change leaves no note to be read (undo, clearing). */
  announcement: string;
  undo: () => void;
  close: () => void;
}

export const NoteContext = createContext<NoteApi>({ note: null, announcement: '', undo: () => undefined, close: () => undefined });

/** The title of the card a mark belongs to. */
export const SourceContext = createContext('');

/** The clickable state of one card's category column, for its drawing to read. */
export interface Marks {
  /** At least one mark can filter. A card with none draws exactly as before. */
  active: boolean;
  target: (index: number) => MarkTarget | null;
  lit: (index: number) => boolean;
  /** A filter value is set on this card's marks, so the others dim. */
  dimming: boolean;
  litIndex: number | null;
  /** Where keyboard focus enters: the lit mark, else the first one that can filter. */
  start: number;
  /** The roving tab stop: 0 for the chosen mark, else the one last focused, else the first. */
  tabIndex: (index: number) => 0 | -1;
  focused: (index: number) => void;
  /** The tooltip's last line, or null when the mark does nothing. */
  hint: (index: number) => string | null;
  /** The sentence a screen reader gets for the mark. */
  label: (index: number, name: string, figure: string | null) => string;
  pick: (index: number, event: Event | null, anchor: Element | null, figure: string | null) => void;
}

/**
 * The marks of a card whose category is `column`: which can filter the
 * dashboard, which is lit by the filter's value, and the click. `folded` is
 * the number of real rows before a pie's "other" slice.
 */
export function useMarks(result: QueryResult, column: string | null, folded?: number): Marks {
  const { filters, applied, pick } = useContext(DrillContext);
  const source = useContext(SourceContext);
  const [stop, setStop] = useState<number | null>(null);
  const targets = useMemo(() => columnTargets(result, column, filters, folded), [result, column, filters, folded]);
  return useMemo(() => {
    const at = (index: number) => targets[index] ?? null;
    const lit = (index: number) => {
      const target = at(index);
      return target !== null && isLit(target, applied);
    };
    const first = targets.findIndex((target) => target !== null);
    const litIndex = targets.findIndex((_, index) => lit(index));
    const start = litIndex >= 0 ? litIndex : first;
    return {
      active: first >= 0,
      target: at,
      lit,
      dimming: litIndex >= 0,
      litIndex: litIndex >= 0 ? litIndex : null,
      start: Math.max(start, 0),
      tabIndex: (index) => (index === (stop ?? start) ? 0 : -1),
      focused: setStop,
      hint(index) {
        const target = at(index);
        if (target === null) {
          return null;
        }
        return fill(t(isChosen(target, applied) ? 'drill.hint_remove' : 'drill.hint_filter'), { value: target.value });
      },
      label: (index, name, figure) => (figure === null || at(index) === null ? name : fill(t('drill.mark_label'), { name, figure })),
      pick(index, event, anchor, figure) {
        const target = at(index);
        if (target !== null) {
          pick({ target, source, point: pointOf(event, anchor), figure, returnTo: anchor instanceof HTMLElement ? anchor : null });
        }
      },
    };
  }, [targets, applied, pick, source, stop]);
}
