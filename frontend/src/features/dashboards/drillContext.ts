import { createContext, useContext, useMemo, useState } from 'react';

import type { DashboardFilter, FilterValues, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { actionsOf, columnTargets, fill, isChosen, isLit, pointOf, type MarkTarget, type Point } from './drill';

/** What a click asks of the dashboard: one value, said by one card, and what it can do. */
export interface PickRequest {
  target: MarkTarget;
  /** The card's title, for the note. */
  source: string;
  /** The card whose rows the click can open. */
  cardId: number;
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

/** The card a mark belongs to: its title for the note, and what a click on it may do. */
export interface CardInfo {
  id: number | null;
  title: string;
  /** The card has a rows source (`rows` of the dashboard reply). */
  rows: boolean;
  /** `click: "off"`: the card's marks do nothing at all. */
  off: boolean;
}

export const CardContext = createContext<CardInfo>({ id: null, title: '', rows: false, off: false });

/** Whether the card's rows can be opened from a click: it has a source, has not turned clicks off, and is a saved card. */
export function cardRows(card: CardInfo): boolean {
  return card.rows && !card.off && card.id !== null;
}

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
  /** The mark opens a menu: it has two actions. */
  menu: (index: number) => boolean;
  /** The sentence a screen reader gets for the mark. */
  label: (index: number, name: string, figure: string | null) => string;
  pick: (index: number, event: Event | null, anchor: Element | null, figure: string | null) => void;
}

const NO_FILTERS: readonly DashboardFilter[] = [];

/** The tooltip's last line: what a click does, or that it opens a choice (DESIGN.md, Click on a mark). */
export function hintKey(target: MarkTarget, applied: FilterValues): 'drill.hint_filter' | 'drill.hint_remove' | 'drill.hint_rows' | 'drill.hint_options' {
  if (actionsOf(target).length > 1) {
    return 'drill.hint_options';
  }
  if (target.filter === null) {
    return 'drill.hint_rows';
  }
  return isChosen(target, applied) ? 'drill.hint_remove' : 'drill.hint_filter';
}

/**
 * The marks of a card whose category is `column`: which can filter the
 * dashboard, which is lit by the filter's value, and the click. `folded` is
 * the number of real rows before a pie's "other" slice.
 */
export function useMarks(result: QueryResult, column: string | null, folded?: number, action: 'all' | 'rows' = 'all'): Marks {
  const { filters, applied, pick } = useContext(DrillContext);
  const card = useContext(CardContext);
  const [stop, setStop] = useState<number | null>(null);
  const named = card.off || action === 'rows' ? NO_FILTERS : filters;
  const rows = cardRows(card);
  const targets = useMemo(() => columnTargets(result, column, named, folded, rows), [result, column, named, folded, rows]);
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
        return fill(t(hintKey(target, applied)), { value: target.value });
      },
      menu: (index) => {
        const target = at(index);
        return target !== null && actionsOf(target).length > 1;
      },
      label: (index, name, figure) => (figure === null || at(index) === null ? name : fill(t('drill.mark_label'), { name, figure })),
      pick(index, event, anchor, figure) {
        const target = at(index);
        if (target !== null && card.id !== null) {
          pick({ target, source: card.title, cardId: card.id, point: pointOf(event, anchor), figure, returnTo: anchor instanceof HTMLElement ? anchor : null });
        }
      },
    };
  }, [targets, applied, pick, card, stop]);
}
