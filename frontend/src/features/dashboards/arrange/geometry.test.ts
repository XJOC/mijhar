import { describe, expect, it } from 'vitest';

import { cellAt, dragCell, keyPatch, sizeAt, type GridMetrics } from './geometry';

// 24 100px columns with 12px gaps, rows of 174px.
const rtl: GridMetrics = { left: 0, right: 2676, top: 0, gap: 12, rowHeight: 174, rtl: true };
const ltr: GridMetrics = { ...rtl, rtl: false };

describe('cellAt', () => {
  it('counts columns from the inline start in either direction', () => {
    expect(cellAt(rtl, 2670, 10)).toEqual({ col: 1, row: 1 });
    expect(cellAt(rtl, 5, 200)).toEqual({ col: 24, row: 2 });
    expect(cellAt(ltr, 5, 200)).toEqual({ col: 1, row: 2 });
    expect(cellAt(ltr, 2670, 10)).toEqual({ col: 24, row: 1 });
  });

  it('holds a point outside the board at its edge', () => {
    expect(cellAt(ltr, -50, -50)).toEqual({ col: 1, row: 1 });
    expect(cellAt(ltr, 3000, 10).col).toBe(24);
  });
});

describe('dragCell', () => {
  it('moves a card once the centre of its first cell passes into the next one', () => {
    // The dragged card's inline-start edge and top.
    expect(dragCell(ltr, 40, 80)).toEqual({ col: 1, row: 1 });
    expect(dragCell(ltr, 70, 110)).toEqual({ col: 2, row: 2 });
    expect(dragCell(rtl, 2676 - 70, 0).col).toBe(2);
  });
});

describe('sizeAt', () => {
  it('snaps to whole columns and rows, toward the inline end and the block end', () => {
    expect(sizeAt(ltr, { start: 0, top: 0, col: 1 }, 150, 200)).toEqual({ width: 2, height: 2 });
    expect(sizeAt(rtl, { start: 2676, top: 0, col: 1 }, 2526, 200)).toEqual({ width: 2, height: 2 });
  });

  it('stops at the board edge and between 1 and 3 rows', () => {
    expect(sizeAt(ltr, { start: 2464, top: 0, col: 23 }, 3000, 900)).toEqual({ width: 2, height: 3 });
    expect(sizeAt(ltr, { start: 2464, top: 0, col: 23 }, 0, -40)).toEqual({ width: 1, height: 1 });
  });
});

describe('keyPatch', () => {
  const card = { col: 2, row: 2, width: 2, height: 2 };

  it('moves one cell, with the right arrow toward the inline start in rtl', () => {
    expect(keyPatch('ArrowRight', false, card, true)).toEqual({ ...card, col: 1 });
    expect(keyPatch('ArrowRight', false, card, false)).toEqual({ ...card, col: 3 });
    expect(keyPatch('ArrowUp', false, card, true)).toEqual({ ...card, row: 1 });
    expect(keyPatch('ArrowDown', false, card, true)).toEqual({ ...card, row: 3 });
  });

  it('sizes with Shift', () => {
    expect(keyPatch('ArrowLeft', true, card, true)).toEqual({ ...card, width: 3 });
    expect(keyPatch('ArrowUp', true, card, true)).toEqual({ ...card, height: 1 });
  });

  it('says a full-width card has nowhere to go sideways, and ignores other keys', () => {
    const wide = { ...card, col: 1, width: 24 };
    expect(keyPatch('ArrowLeft', false, wide, true)).toBe('wide');
    expect(keyPatch('ArrowDown', false, wide, true)).toEqual({ ...wide, row: 3 });
    expect(keyPatch('a', false, card, true)).toBeNull();
  });
});
