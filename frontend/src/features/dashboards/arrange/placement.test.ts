import { describe, expect, it } from 'vitest';

import type { Widget } from '../../../api/types';
import { isArranged } from '../grid';
import { boxesOf, changedCount, fold, freeCells, freeSlots, matchWidths, readingOrder, settle, type Box } from './placement';

type Source = Pick<Widget, 'id' | 'chart_type' | 'width' | 'height' | 'col' | 'row'>;

function card(id: number, width: number, height: number, chart: Widget['chart_type'] = 'kpi'): Source {
  return { id, chart_type: chart, width, height, col: null, row: null };
}

function box(id: number, col: number, row: number, width = 1, height = 1, heading = false): Box {
  return { id, col, row, width, height, heading };
}

/** "id@col,row WxH" per card in reading order: a whole board in one line. */
function drawn(boxes: readonly Box[]): string[] {
  return readingOrder(boxes).map((b) => `${String(b.id)}@${String(b.col)},${String(b.row)} ${String(b.width)}x${String(b.height)}`);
}

function overlaps(boxes: readonly Box[]): boolean {
  const cells = boxes.flatMap((b) =>
    Array.from({ length: b.width * b.height }, (_, i) => `${String(b.col + (i % b.width))}:${String(b.row + Math.floor(i / b.width))}`),
  );
  return new Set(cells).size !== cells.length;
}

describe('boxesOf', () => {
  it('flows an unarranged tab as the CSS grid draws it: forward only, never back into a gap', () => {
    // 1 (18 wide), 2 (12 wide) does not fit beside it, 3 (6 wide) goes after 2, not back into the hole at column 19.
    const boxes = boxesOf([card(1, 18, 1), card(2, 12, 1), card(3, 6, 1)]);
    expect(drawn(boxes)).toEqual(['1@1,1 18x1', '2@1,2 12x1', '3@13,2 6x1']);
  });

  it('flows around a tall card', () => {
    const boxes = boxesOf([card(1, 6, 3), card(2, 18, 1), card(3, 18, 1), card(4, 24, 1)]);
    expect(drawn(boxes)).toEqual(['1@1,1 6x3', '2@7,1 18x1', '3@7,2 18x1', '4@1,4 24x1']);
  });

  it('gives a heading a full row and starts a new board under it', () => {
    const boxes = boxesOf([card(1, 6, 2), card(2, 24, 1, 'heading'), card(3, 12, 1)]);
    expect(drawn(boxes)).toEqual(['1@1,1 6x2', '2@1,3 24x1', '3@1,4 12x1']);
    expect(boxes[1]?.heading).toBe(true);
  });

  it('keeps the saved places of an arranged tab', () => {
    const saved = [{ ...card(1, 2, 1), col: 3, row: 2 }];
    expect(isArranged(saved)).toBe(true);
    expect(drawn(boxesOf(saved))).toEqual(['1@3,2 2x1']);
  });

  it('reads a tab with a card without a place as unarranged', () => {
    const mixed = [{ ...card(1, 1, 1), col: 3, row: 2 }, card(2, 1, 1)];
    expect(isArranged(mixed)).toBe(false);
    expect(isArranged([])).toBe(false);
    expect(drawn(boxesOf(mixed))).toEqual(['1@1,1 1x1', '2@2,1 1x1']);
  });
});

describe('settle', () => {
  it('swaps two cards: the covered one moves within its rows, nearest column first', () => {
    const board = [box(1, 1, 1, 3, 2), box(2, 4, 1, 1, 2)];
    expect(drawn(settle(board, 2, { col: 1, row: 1 }))).toEqual(['2@1,1 1x2', '1@2,1 3x2']);
  });

  it('drops a covered card below the card that covered it when its rows are full', () => {
    const board = [box(1, 1, 1, 24, 1), box(2, 1, 2, 24, 1), box(3, 1, 3, 12, 1)];
    expect(drawn(settle(board, 3, { col: 1, row: 1 }))).toEqual(['3@1,1 12x1', '1@1,2 24x1', '2@1,3 24x1']);
  });

  it('pushes down in a cascade and leaves no two cards in one cell', () => {
    const board = [box(1, 1, 1, 24, 1), box(2, 1, 2, 12, 2), box(3, 13, 2, 12, 1), box(4, 13, 3, 12, 1)];
    expect(overlaps(settle(board, 1, { row: 2 }))).toBe(false);
  });

  it('pulls the column back when the card would pass the inline end, and keeps sizes in bounds', () => {
    const board = [box(1, 1, 1, 18, 1)];
    expect(drawn(settle(board, 1, { col: 24 }))).toEqual(['1@7,1 18x1']);
    expect(drawn(settle(board, 1, { width: 25, height: 9, row: -2 }))).toEqual(['1@1,1 24x3']);
  });

  it('keeps a heading full width and one row high', () => {
    const board = [box(1, 1, 1, 24, 1, true)];
    expect(drawn(settle(board, 1, { col: 3, width: 1, height: 3 }))).toEqual(['1@1,1 24x1']);
  });

  it('never leaves an overlap, whatever the board and the change', () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    for (let round = 0; round < 400; round += 1) {
      const source = Array.from({ length: 2 + random(10) }, (_, i) => card(i + 1, 1 + random(24), 1 + random(3)));
      const board = boxesOf(source);
      const id = 1 + random(source.length);
      const next = settle(board, id, { col: 1 + random(24), row: 1 + random(8), width: 1 + random(24), height: 1 + random(3) });
      expect(overlaps(next)).toBe(false);
      const matched = matchWidths(next, new Set([1, 2, 4, 6]), 1 + random(24));
      expect(overlaps(matched)).toBe(false);
      expect(matched.every((b) => b.col >= 1 && b.col + b.width <= 25 && b.row >= 1)).toBe(true);
      expect(next.every((b) => b.col >= 1 && b.col + b.width <= 25 && b.row >= 1)).toBe(true);
    }
  });
});

describe('fold, free cells and changes', () => {
  it('folds an empty row away and keeps a partial gap', () => {
    const board = [box(1, 2, 2), box(2, 1, 5, 1, 2)];
    expect(drawn(fold(board))).toEqual(['1@2,1 1x1', '2@1,2 1x2']);
  });

  it('lists every free cell, and the extra rows under the last card', () => {
    expect(freeCells([box(1, 1, 1, 23, 1)], 0)).toEqual([{ col: 24, row: 1 }]);
    expect(freeCells([box(1, 1, 1, 24, 1)], 1)).toHaveLength(24);
    expect(freeCells([], 1)).toHaveLength(24);
  });

  it('offers quarter-width tap targets and never covers a card in a partial gap', () => {
    const slots = freeSlots([box(1, 1, 1, 8), box(2, 17, 1, 8)]);
    expect(slots.slice(0, 2)).toEqual([{ col: 9, row: 1, width: 6 }, { col: 15, row: 1, width: 2 }]);
    expect(slots.slice(2).map((cell) => cell.col)).toEqual([1, 7, 13, 19]);
  });

  it('counts the cards whose place or size differs', () => {
    const base = [box(1, 1, 1), box(2, 2, 1)];
    expect(changedCount(base, base)).toBe(0);
    expect(changedCount(base, [box(1, 1, 2), box(2, 2, 1, 2)])).toBe(2);
  });
});
