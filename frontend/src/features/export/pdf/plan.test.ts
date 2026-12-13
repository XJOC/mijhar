import { describe, expect, test } from 'vitest';

import { chunkRows, planPages, type PlanCard, type PlanHeading, type PlanTab } from './plan';

let nextId = 1;
function card(cols: number, rows: number): PlanCard {
  nextId += 1;
  return { kind: 'card', id: nextId, cols, rows };
}
function heading(): PlanHeading {
  nextId += 1;
  return { kind: 'heading', id: nextId };
}
function tab(name: string | null, ...items: (PlanCard | PlanHeading)[]): PlanTab {
  return { name, items };
}

/** The ids of the cards on each page, in board order. */
function ids(pages: ReturnType<typeof planPages>): number[][] {
  return pages.map((page) => page.blocks.flatMap((block) => (block.kind === 'board' ? block.cards.map((placed) => placed.id) : [])));
}

describe('planPages', () => {
  test('places three equal thirds in a row with and without seams', () => {
    for (const layout of ['seamed', 'spaced'] as const) {
      const [page] = planPages([tab(null, card(8, 1), card(8, 1), card(8, 1))], layout);
      const block = page?.blocks.find((item) => item.kind === 'board');
      expect(block?.cards.map(({ col, row, cols }) => [col, row, cols])).toEqual([[0, 0, 8], [8, 0, 8], [16, 0, 8]]);
    }
  });

  test('a short dashboard is one page, cards placed left to right', () => {
    const a = card(12, 1);
    const b = card(12, 1);
    const c = card(24, 1);
    const [page, ...rest] = planPages([tab(null, a, b, c)], 'seamed');
    expect(rest).toEqual([]);
    expect(page?.first).toBe(true);
    const board = page?.blocks[0];
    expect(board?.kind === 'board' ? board.cards.map((placed) => [placed.col, placed.row]) : []).toEqual([[0, 0], [12, 0], [0, 1]]);
  });

  test('a card that does not fit moves whole to the next page; none is cut', () => {
    // The first page holds 3 rows below the full header (705 - 100 = 605px = 3 rows of 174).
    const items = [card(24, 2), card(24, 2), card(24, 1)];
    const pages = planPages([tab(null, ...items)], 'seamed');
    const [first, second, third] = items.map((item) => item.id);
    expect(ids(pages)).toEqual([[first], [second, third]]);
    for (const page of pages) {
      for (const block of page.blocks) {
        if (block.kind === 'board') {
          for (const placed of block.cards) {
            expect(placed.row + placed.rows).toBeLessThanOrEqual(block.rows);
          }
        }
      }
    }
  });

  test('no card ends below the page: every board fits in the room its page has', () => {
    const items = Array.from({ length: 14 }, () => card(12, 2));
    const pages = planPages([tab(null, ...items)], 'seamed');
    for (const page of pages) {
      const rows = page.blocks.reduce((sum, block) => sum + (block.kind === 'board' ? block.rows : 0), 0);
      expect(rows).toBeLessThanOrEqual(3);
    }
    expect(pages.flatMap((page) => page.blocks).flatMap((block) => (block.kind === 'board' ? block.cards : [])).length).toBe(14);
  });

});

describe('planPages across tabs and headings', () => {
  test('each tab starts a new page', () => {
    const pages = planPages([tab('نظرة عامة', card(6, 1)), tab('المدن', card(6, 1))], 'seamed');
    expect(pages.map((page) => [page.tab, page.first])).toEqual([[0, true], [1, true]]);
  });

  test('a tab with no cards makes no page', () => {
    expect(planPages([tab('فارغ'), tab('المدن', card(6, 1))], 'seamed').map((page) => page.tab)).toEqual([1]);
  });

  test('a heading moves to the next page with the card after it', () => {
    // Three rows fill the first page; the heading and the card after it will not fit there.
    const filler = card(24, 3);
    const title = heading();
    const after = card(24, 1);
    const pages = planPages([tab(null, filler, title, after)], 'seamed');
    expect(pages).toHaveLength(2);
    expect(pages[0]?.blocks.map((block) => block.kind)).toEqual(['board']);
    expect(pages[1]?.blocks.map((block) => block.kind)).toEqual(['heading', 'board']);
  });

  test('a heading that fits stays on the page with its card', () => {
    const pages = planPages([tab(null, card(24, 1), heading(), card(24, 1))], 'seamed');
    expect(pages).toHaveLength(1);
    expect(pages[0]?.blocks.map((block) => block.kind)).toEqual(['board', 'heading', 'board']);
  });

  test('a width or height outside the board is clamped', () => {
    const [page] = planPages([tab(null, card(54, 9))], 'seamed');
    const board = page?.blocks[0];
    expect(board?.kind === 'board' ? [board.cards[0]?.cols, board.cards[0]?.rows] : []).toEqual([24, 3]);
  });
});

describe('chunkRows', () => {
  test('fills the first page, then the next ones', () => {
    expect(chunkRows(100, 10, 25)).toEqual([10, 25, 25, 25, 15]);
  });

  test('a short table is one chunk, an empty one an empty chunk', () => {
    expect(chunkRows(4, 10, 25)).toEqual([4]);
    expect(chunkRows(0, 10, 25)).toEqual([0]);
  });
});
