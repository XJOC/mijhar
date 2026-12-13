import { describe, expect, it } from 'vitest';

import type { Box } from './placement';
import { HISTORY_LIMIT, sessionReducer, startSession, type Session, type SessionAction } from './session';

const box = (id: number, col: number, row: number, width = 1, height = 1): Box => ({ id, col, row, width, height, heading: false });
const places = (session: Session) => session.boxes.map((b) => `${String(b.id)}@${String(b.col)},${String(b.row)} ${String(b.width)}x${String(b.height)}`);
const run = (session: Session, ...actions: SessionAction[]) => actions.reduce(sessionReducer, session);

const TWO_ROWS = startSession([box(1, 1, 1, 24), box(2, 1, 2, 24)]);

describe('sessionReducer', () => {
  it('previews from where the card was picked up, so moving back puts the others back', () => {
    const held = run(TWO_ROWS, { type: 'hold', id: 1, how: 'drag' }, { type: 'try', patch: { row: 2 } });
    expect(places(held)).toEqual(['1@1,2 24x1', '2@1,3 24x1']);
    expect(places(run(held, { type: 'try', patch: { row: 1 } }))).toEqual(['1@1,1 24x1', '2@1,2 24x1']);
  });

  it('keeps the empty row during the preview and folds it when the card lands', () => {
    const preview = run(TWO_ROWS, { type: 'hold', id: 1, how: 'drag' }, { type: 'try', patch: { row: 3 } });
    expect(places(preview)).toEqual(['1@1,3 24x1', '2@1,2 24x1']);
    const landed = run(preview, { type: 'drop' });
    expect(places(landed)).toEqual(['1@1,2 24x1', '2@1,1 24x1']);
    expect(landed.selected).toBe(1);
    expect(landed.held).toBeNull();
  });

  it('lets a card go one row below the last one and no further', () => {
    const held = run(TWO_ROWS, { type: 'hold', id: 1, how: 'keys' }, { type: 'try', patch: { row: 40 } });
    expect(held.boxes[0]?.row).toBe(3);
  });

  it('puts everything back on abandon, with nothing to undo', () => {
    const back = run(TWO_ROWS, { type: 'hold', id: 1, how: 'drag' }, { type: 'try', patch: { row: 3 } }, { type: 'abandon' });
    expect(back.boxes).toEqual(TWO_ROWS.boxes);
    expect(back.history).toHaveLength(0);
  });

  it('undoes a landed change, and records none for a card dropped where it was', () => {
    const same = run(TWO_ROWS, { type: 'hold', id: 1, how: 'drag' }, { type: 'drop' });
    expect(same.history).toHaveLength(0);
    const sized = run(TWO_ROWS, { type: 'change', id: 1, patch: { width: 2 } });
    expect(places(sized)).toEqual(['1@1,1 2x1', '2@1,2 24x1']);
    expect(run(sized, { type: 'undo' }).boxes).toEqual(TWO_ROWS.boxes);
    expect(run(TWO_ROWS, { type: 'undo' })).toBe(TWO_ROWS);
  });

  it('does not undo while a card is held, and keeps the last 50 changes only', () => {
    let session = TWO_ROWS;
    for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) {
      session = run(session, { type: 'change', id: 1, patch: { height: 1 + ((i + 1) % 3) } });
    }
    expect(session.history).toHaveLength(HISTORY_LIMIT);
    const held = run(session, { type: 'hold', id: 1, how: 'keys' });
    expect(run(held, { type: 'undo' })).toBe(held);
  });

  it('puts a held card down before another one is chosen or sized', () => {
    const preview = run(TWO_ROWS, { type: 'hold', id: 1, how: 'keys' }, { type: 'try', patch: { row: 3 } });
    const chosen = run(preview, { type: 'select', id: 2 });
    expect(chosen.held).toBeNull();
    expect(places(chosen)).toEqual(['1@1,2 24x1', '2@1,1 24x1']);
    expect(chosen.history).toHaveLength(1);
  });
});

describe('matching indicator widths', () => {
  it('retains the anchors of a manual group and keeps headings between sections', () => {
    const heading = { ...box(3, 1, 2, 24), heading: true };
    const base = startSession([box(1, 5, 1, 8), box(2, 13, 1, 6), heading, box(4, 7, 3, 6), box(5, 19, 3, 6)]);
    const next = run(base, { type: 'match', id: 1, ids: new Set([1, 2, 4]) });
    expect(places(next)).toEqual(['1@5,1 8x1', '2@13,1 8x1', '3@1,2 24x1', '4@7,3 8x1', '5@19,3 6x1']);
    expect(run(next, { type: 'undo' }).boxes).toEqual(base.boxes);
  });

  it('leaves deliberate empty rows untouched on a repeated size selection', () => {
    const base = startSession([box(1, 3, 1, 8), box(2, 2, 3, 8)]);
    const next = run(base, { type: 'change', id: 1, patch: { width: 8 } }, { type: 'match', id: 1, ids: new Set([1, 2]) });
    expect(next.boxes).toEqual(base.boxes);
    expect(next.history).toHaveLength(0);
  });

  it('sets three thirds in reading order, leaves other widths intact, and undoes the whole step', () => {
    const base = startSession([box(1, 1, 1, 6), box(2, 7, 1, 6), box(3, 13, 1, 6), box(4, 19, 1, 6), box(5, 1, 2, 16, 2)]);
    const one = run(base, { type: 'change', id: 1, patch: { width: 8 } });
    const same = run(one, { type: 'match', id: 1, ids: new Set([1, 2, 3, 4]) });
    expect(places(same)).toEqual(['1@1,1 8x1', '2@9,1 8x1', '3@17,1 8x1', '4@1,2 8x1', '5@9,2 16x2']);
    expect(run(same, { type: 'undo' }).boxes).toEqual(one.boxes);
    expect(run(same, { type: 'undo' }, { type: 'undo' }).boxes).toEqual(base.boxes);
  });
});
