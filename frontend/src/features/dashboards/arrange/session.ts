/*
 * One visit to arrange mode: where the cards were, where they are, and how to get back. A card being dragged,
 * sized or carried by the keyboard is previewed from the places it was picked up in, and lands on drop.
 */
import { changedCount, fold, lastRow, matchWidths, settle, type Box, type Patch } from './placement';

export const HISTORY_LIMIT = 50;

export type Hold = 'drag' | 'resize' | 'keys';

export interface Session {
  /** The saved places, which the change note counts against. */
  base: readonly Box[];
  boxes: readonly Box[];
  history: readonly (readonly Box[])[];
  selected: number | null;
  held: { id: number; how: Hold; before: readonly Box[] } | null;
}

export type SessionAction =
  | { type: 'select'; id: number | null }
  | { type: 'hold'; id: number; how: Hold }
  /** Where the held card would go, counted from the places it was picked up in. */
  | { type: 'try'; patch: Patch }
  | { type: 'drop' }
  | { type: 'abandon' }
  /** A change that lands at once: a click on a free cell, or a size control. */
  | { type: 'change'; id: number; patch: Patch }
  | { type: 'match'; id: number; ids: ReadonlySet<number> }
  | { type: 'undo' };

export function startSession(boxes: readonly Box[]): Session {
  return { base: boxes, boxes, history: [], selected: null, held: null };
}

/** A card goes no further down than one row below the last one: the extra row the board shows. */
function within(boxes: readonly Box[], patch: Patch): Patch {
  return patch.row === undefined ? patch : { ...patch, row: Math.min(patch.row, lastRow(boxes) + 1) };
}

function landed(session: Session, before: readonly Box[], after: readonly Box[], selected: number): Session {
  if (changedCount(before, after) === 0) return { ...session, boxes: before, selected, held: null };
  const boxes = fold(after);
  const history = changedCount(before, boxes) === 0 ? session.history : [...session.history, before].slice(-HISTORY_LIMIT);
  return { ...session, boxes, history, selected, held: null };
}

/** Choosing, sizing or picking up a card while one is held puts the held one down first. */
const LANDS_FIRST: ReadonlySet<SessionAction['type']> = new Set(['select', 'hold', 'change', 'match']);

export function sessionReducer(current: Session, action: SessionAction): Session {
  const session = current.held !== null && LANDS_FIRST.has(action.type) ? sessionReducer(current, { type: 'drop' }) : current;
  const { held } = session;
  switch (action.type) {
    case 'select':
      return { ...session, selected: action.id };
    case 'hold':
      return { ...session, selected: action.id, held: { id: action.id, how: action.how, before: session.boxes } };
    case 'try':
      return held === null ? session : { ...session, boxes: settle(held.before, held.id, within(held.before, action.patch)) };
    case 'drop':
      return held === null ? session : landed(session, held.before, session.boxes, held.id);
    case 'abandon':
      return held === null ? session : { ...session, boxes: held.before, held: null };
    case 'change':
      return landed(session, session.boxes, settle(session.boxes, action.id, within(session.boxes, action.patch)), action.id);
    case 'match': {
      const card = session.boxes.find((box) => box.id === action.id);
      if (card === undefined || card.heading || !action.ids.has(card.id)) return session;
      const matched = matchWidths(session.boxes, action.ids, card.width);
      return landed(session, session.boxes, matched, card.id);
    }
    case 'undo': {
      const last = session.history.at(-1);
      return held !== null || last === undefined ? session : { ...session, boxes: last, history: session.history.slice(0, -1) };
    }
  }
}
