import { expect, test } from 'vitest';

import { kpiLineMode, markedPair, tipPlacement, trendFrame, trendPath, trendPoints } from './trend';

test('the line sits beside the figure in a wide one-row cell, under it when the cell is taller', () => {
  expect(kpiLineMode({ rows: 1, width: 400, height: 150 })).toBe('side');
  expect(kpiLineMode({ rows: 2, width: 250, height: 340 })).toBe('below');
  expect(kpiLineMode({ rows: 3, width: 800, height: 520 })).toBe('below');
});

test('a one-row cell 300 to 400px wide with 40px or more to spare takes a short line under the figure', () => {
  expect(kpiLineMode({ rows: 1, width: 399, height: 72 + 40 })).toBe('compact');
  expect(kpiLineMode({ rows: 1, width: 300, height: 72 + 40 })).toBe('compact');
  expect(kpiLineMode({ rows: 1, width: 399, height: 72 + 39 })).toBe('none');
});

test('a narrow one-row cell has no line', () => {
  expect(kpiLineMode({ rows: 1, width: 299, height: 200 })).toBe('none');
  expect(kpiLineMode({ rows: 1, width: 180, height: 150 })).toBe('none');
});

test('the frame keeps 6px at each side, and more room above and below once it is 120px tall', () => {
  expect(trendFrame(300, 80)).toEqual({ width: 300, height: 80, padX: 6, padY: 8, rules: false });
  expect(trendFrame(300, 120)).toEqual({ width: 300, height: 120, padX: 6, padY: 18, rules: true });
});

test('points run from edge to edge, the lowest value at the bottom and the highest at the top', () => {
  const frame = trendFrame(106, 100);
  const points = trendPoints([10, 30, 20], frame);
  expect(points.map((point) => point?.x)).toEqual([6, 53, 100]);
  expect(points[0]?.y).toBe(92);
  expect(points[1]?.y).toBe(8);
  expect(points[2]?.y).toBe(50);
});

test('a flat series draws through the middle', () => {
  const points = trendPoints([5, 5, 5], trendFrame(106, 100));
  expect(points.map((point) => point?.y)).toEqual([50, 50, 50]);
});

test('a NULL leaves a gap: the path lifts the pen and starts again', () => {
  const frame = trendFrame(106, 100);
  expect(trendPath(trendPoints([10, null, 30, 20], frame))).toMatch(/^M[^M]+M[^M]+L[^M]+$/);
  expect(trendPath(trendPoints([10, 30], frame))).toBe('M6,92L100,8');
});

test('the pointer marks the point under it against the one before, never the first alone', () => {
  const frame = trendFrame(106, 100);
  expect(markedPair(0, frame, 4)).toBe(1);
  expect(markedPair(53, frame, 3)).toBe(1);
  expect(markedPair(80, frame, 3)).toBe(2);
  expect(markedPair(500, frame, 3)).toBe(2);
});

test('the tooltip sits after the current point, and before the previous one past 55% of the width', () => {
  const frame = trendFrame(600, 100);
  const early = tipPlacement({ x: 100, previousX: 80, high: false }, frame);
  expect(early).toEqual({ side: 'after', offset: 100 + 14, edge: 'top' });
  const late = tipPlacement({ x: 500, previousX: 480, high: false }, frame);
  expect(late).toEqual({ side: 'before', offset: 600 - 480 + 14, edge: 'top' });
});

test('the tooltip drops to the bottom of the plot when the pair is in its upper half', () => {
  const frame = trendFrame(600, 100);
  expect(tipPlacement({ x: 100, previousX: 80, high: true }, frame).edge).toBe('bottom');
});

test('when the preferred side has no room for the tooltip the other side is taken', () => {
  // Past 55% it would go before the previous point, but only 86px lie there.
  const placed = tipPlacement({ x: 340, previousX: 100, high: false }, trendFrame(600, 100));
  expect(placed).toEqual({ side: 'after', offset: 340 + 14, edge: 'top' });
});

test('when neither side has room the tooltip is held inside the plot', () => {
  const placed = tipPlacement({ x: 254, previousX: 133, high: false }, trendFrame(260, 100));
  expect(placed.side).toBe('before');
  expect(placed.offset).toBe(260 - 168);
});
