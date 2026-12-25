import { createContext, useContext, useLayoutEffect, useMemo, useState } from 'react';

import type { BoardLink, DashboardFilter, FilterValues, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { focusHeading } from './boardReturnFocus';
import { columnTargets, fill, isChosen, isLit, opensMenu, pointOf, splitTargets, type MarkTarget, type Point, type SeriesCells } from './drill';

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
  links?: ReadonlyMap<number, BoardLink>;
  pick: (request: PickRequest) => void;
  /** Applies other filter values: a board's own way to, for the card opened large over it, which has its own menu. */
  change?: (values: FilterValues) => void;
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

/** Whether a click's menu is open over the board. */
export const MenuOpenContext = createContext(false);

type BoardReturn = { cardId: number; column: string; value: string };
export const BoardReturnContext = createContext<BoardReturn | null>(null);

/** A canvas has a single tab stop. A missing category must not focus a different one. */
function useReturningIndex(cardId: number | null, targets: readonly (MarkTarget | null)[]) {
  const mark = useContext(BoardReturnContext);
  const returning = mark && mark.cardId === cardId;
  const index = returning ? targets.findIndex((one) => one?.column === mark.column && one.value === mark.value) : -1;
  useLayoutEffect(() => {
    if (!returning || index >= 0) return;
    const plot = document.querySelector<HTMLElement>(`[data-card="${String(cardId)}"] [role="group"][tabindex][aria-roledescription]`);
    if (!plot) return;
    if (document.activeElement === plot) {
      focusHeading();
      return;
    }
    plot.addEventListener('focus', focusHeading, { once: true });
    return () => plot.removeEventListener('focus', focusHeading);
  }, [returning, index, cardId]);
  return index;
}

function focusTarget(anchor: Element | null): HTMLElement | null {
  if (anchor instanceof HTMLCanvasElement) {
    return anchor.parentElement?.querySelector<HTMLElement>('[role="group"][tabindex][aria-roledescription]') ?? null;
  }
  return anchor instanceof HTMLElement ? anchor : null;
}

/** Whether the card's rows can be opened from a click: it has a source, has not turned clicks off, and is a saved card. */
export function cardRows(card: CardInfo): boolean {
  return card.rows && !card.off && card.id !== null;
}

/** The clickable state of one card's category column, for its drawing to read. */
export interface Marks {
  /** A card with no action draws exactly as before. */
  active: boolean;
  target: (index: number) => MarkTarget | null;
  lit: (index: number) => boolean;
  /** A filter value is set on this card's marks, so the others dim. */
  dimming: boolean;
  litIndex: number | null;
  /** Returning to a plot takes precedence over the lit mark or first action. */
  start: number;
  /** The roving tab stop: 0 for the chosen mark, else the one last focused, else the first. */
  tabIndex: (index: number) => 0 | -1;
  focused: (index: number) => void;
  /** The tooltip's last line, or null when the mark does nothing. */
  hint: (index: number) => string | null;
  /** Whether a keyboard activation opens a menu. */
  menu: (index: number) => boolean;
  /** The sentence a screen reader gets for the mark. */
  label: (index: number, name: string, figure: string | null) => string;
  pick: (index: number, event: Event | null, anchor: Element | null, figure: string | null) => void;
}

const NO_FILTERS: readonly DashboardFilter[] = [];

/** The tooltip's last line: what a click does, or that it opens a choice (DESIGN.md, Click on a mark). */
export function hintKey(target: MarkTarget, applied: FilterValues) {
  if (target.link && !target.rows && !target.filter) {
    return 'linkMenu.hint';
  }
  if (opensMenu(target)) {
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
 * the number of real rows before a pie's "other" slice. With `series` there
 * is one mark per row and series, the series of a row together.
 */
export function useMarks(result: QueryResult, column: string | null, folded?: number, action: 'all' | 'rows' = 'all', series?: SeriesCells): Marks {
  const { filters, applied, pick, links } = useContext(DrillContext);
  const card = useContext(CardContext);
  const [stop, setStop] = useState<number | null>(null);
  const named = card.off || action === 'rows' ? NO_FILTERS : filters;
  const rows = cardRows(card);
  const link = card.off || card.id === null || action === 'rows' ? undefined : links?.get(card.id);
  const targets = useMemo(
    () => (series === undefined ? columnTargets(result, column, named, folded, rows, link) : splitTargets(result, column, series, named, rows, link)),
    [result, column, named, folded, rows, link, series],
  );
  const returning = useReturningIndex(card.id, targets);
  return useMemo(() => {
    const at = (index: number) => targets[index] ?? null;
    const lit = (index: number) => {
      const target = at(index);
      return target !== null && isLit(target, applied);
    };
    const first = targets.findIndex((target) => target !== null);
    const litIndex = targets.findIndex((_, index) => lit(index));
    const start = returning >= 0 ? returning : litIndex >= 0 ? litIndex : first;
    return {
      active: first >= 0,
      target: at,
      lit,
      dimming: litIndex >= 0,
      litIndex: litIndex >= 0 ? litIndex : null,
      start: stop !== null && at(stop)?.link ? stop : Math.max(start, 0),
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
        return target !== null && opensMenu(target);
      },
      label: (index, name, figure) => (figure === null || at(index) === null ? name : fill(t('drill.mark_label'), { name, figure })),
      pick(index, event, anchor, figure) {
        const target = at(index);
        if (target !== null && card.id !== null) {
          if (target.link) setStop(index);
          pick({ target, source: card.title, cardId: card.id, point: pointOf(event, anchor), figure, returnTo: focusTarget(anchor) });
        }
      },
    };
  }, [targets, applied, pick, card, stop, returning]);
}
