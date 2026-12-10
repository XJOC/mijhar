import { describe, expect, it } from 'vitest';

import type { Box } from './placement';
import { HISTORY_LIMIT, sessionReducer, startSession, type Session, type SessionAction } from './session';

const box = (id: number, col: number, row: number, width = 1, height = 1): Box => ({ id, col, row, width, height, heading: false });
const places = (session: Session) => session.boxes.map((b) => `${String(b.id)}@${String(b.col)},${String(b.row)} ${String(b.width)}x${String(b.height)}`);
const run = (session: Session, ...actions: SessionAction[]) => actions.reduce(sessionReducer, session);

const TWO_ROWS = startSession([box(1, 1, 1, 4), box(2, 1, 2, 4)]);

describe('sessionReducer', () => {
  it('previews from where the card was picked up, so moving back puts the others back', () => {
    const held = run(TWO_ROWS, { type: 'hold', id: 1, how: 'drag' }, { type: 'try', patch: { row: 2 } });
    expect(places(held)).toEqual(['1@1,2 4x1', '2@1,3 4x1']);
    expect(places(run(held, { type: 'try', patch: { row: 1 } }))).toEqual(['1@1,1 4x1', '2@1,2 4x1']);
  });

  it('keeps the empty row during the preview and folds it when the card lands', () => {
    const preview = run(TWO_ROWS, { type: 'hold', id: 1, how: 'drag' }, { type: 'try', patch: { row: 3 } });
    expect(places(preview)).toEqual(['1@1,3 4x1', '2@1,2 4x1']);
    const landed = run(preview, { type: 'drop' });
    expect(places(landed)).toEqual(['1@1,2 4x1', '2@1,1 4x1']);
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
    expect(places(sized)).toEqual(['1@1,1 2x1', '2@1,2 4x1']);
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
    expect(places(chosen)).toEqual(['1@1,2 4x1', '2@1,1 4x1']);
    expect(chosen.history).toHaveLength(1);
  });
});
