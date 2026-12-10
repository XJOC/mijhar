import { describe, expect, it } from 'vitest';

import type { Widget } from '../../../api/types';
import { isArranged } from '../grid';
import { boxesOf, changedCount, fold, freeCells, readingOrder, settle, type Box } from './placement';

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
    // 1 (3 wide), 2 (2 wide) does not fit beside it, 3 (1 wide) goes after 2, not back into the hole at column 4.
    const boxes = boxesOf([card(1, 3, 1), card(2, 2, 1), card(3, 1, 1)]);
    expect(drawn(boxes)).toEqual(['1@1,1 3x1', '2@1,2 2x1', '3@3,2 1x1']);
  });

  it('flows around a tall card', () => {
    const boxes = boxesOf([card(1, 1, 3), card(2, 3, 1), card(3, 3, 1), card(4, 4, 1)]);
    expect(drawn(boxes)).toEqual(['1@1,1 1x3', '2@2,1 3x1', '3@2,2 3x1', '4@1,4 4x1']);
  });

  it('gives a heading a full row and starts a new board under it', () => {
    const boxes = boxesOf([card(1, 1, 2), card(2, 4, 1, 'heading'), card(3, 2, 1)]);
    expect(drawn(boxes)).toEqual(['1@1,1 1x2', '2@1,3 4x1', '3@1,4 2x1']);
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
    const board = [box(1, 1, 1, 4, 1), box(2, 1, 2, 4, 1), box(3, 1, 3, 2, 1)];
    expect(drawn(settle(board, 3, { col: 1, row: 1 }))).toEqual(['3@1,1 2x1', '1@1,2 4x1', '2@1,3 4x1']);
  });

  it('pushes down in a cascade and leaves no two cards in one cell', () => {
    const board = [box(1, 1, 1, 4, 1), box(2, 1, 2, 2, 2), box(3, 3, 2, 2, 1), box(4, 3, 3, 2, 1)];
    expect(overlaps(settle(board, 1, { row: 2 }))).toBe(false);
  });

  it('pulls the column back when the card would pass the inline end, and keeps sizes in bounds', () => {
    const board = [box(1, 1, 1, 3, 1)];
    expect(drawn(settle(board, 1, { col: 4 }))).toEqual(['1@2,1 3x1']);
    expect(drawn(settle(board, 1, { width: 9, height: 9, row: -2 }))).toEqual(['1@1,1 4x3']);
  });

  it('keeps a heading four wide and one row high', () => {
    const board = [box(1, 1, 1, 4, 1, true)];
    expect(drawn(settle(board, 1, { col: 3, width: 1, height: 3 }))).toEqual(['1@1,1 4x1']);
  });

  it('never leaves an overlap, whatever the board and the change', () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    for (let round = 0; round < 400; round += 1) {
      const source = Array.from({ length: 2 + random(10) }, (_, i) => card(i + 1, 1 + random(4), 1 + random(3)));
      const board = boxesOf(source);
      const id = 1 + random(source.length);
      const next = settle(board, id, { col: 1 + random(4), row: 1 + random(8), width: 1 + random(4), height: 1 + random(3) });
      expect(overlaps(next)).toBe(false);
      expect(next.every((b) => b.col >= 1 && b.col + b.width <= 5 && b.row >= 1)).toBe(true);
    }
  });
});

describe('fold, free cells and changes', () => {
  it('folds an empty row away and keeps a partial gap', () => {
    const board = [box(1, 2, 2), box(2, 1, 5, 1, 2)];
    expect(drawn(fold(board))).toEqual(['1@2,1 1x1', '2@1,2 1x2']);
  });

  it('lists every free cell, and the extra rows under the last card', () => {
    expect(freeCells([box(1, 1, 1, 3, 1)], 0)).toEqual([{ col: 4, row: 1 }]);
    expect(freeCells([box(1, 1, 1, 4, 1)], 1)).toHaveLength(4);
    expect(freeCells([], 1)).toHaveLength(4);
  });

  it('counts the cards whose place or size differs', () => {
    const base = [box(1, 1, 1), box(2, 2, 1)];
    expect(changedCount(base, base)).toBe(0);
    expect(changedCount(base, [box(1, 1, 2), box(2, 2, 1, 2)])).toBe(2);
  });
});
