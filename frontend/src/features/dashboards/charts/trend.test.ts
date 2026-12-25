import { expect, test } from 'vitest';

import { kpiLineMode, markedPair, trendNames, peakOf, tipPlacement, trendFrame, trendMass, trendPath, trendPoints } from './trend';

test('the line sits beside the figure in a wide one-row cell, under it when the cell is taller', () => {
  expect(kpiLineMode({ rows: 1, width: 400, height: 150 })).toBe('side');
  expect(kpiLineMode({ rows: 2, width: 250, height: 340 })).toBe('below');
  expect(kpiLineMode({ rows: 3, width: 800, height: 520 })).toBe('below');
});

test('a narrower one-row cell takes a band under the figure once it is 120px tall', () => {
  for (const width of [180, 299, 399]) {
    expect(kpiLineMode({ rows: 1, width, height: 120 })).toBe('compact');
    expect(kpiLineMode({ rows: 1, width, height: 119 })).toBe('none');
  }
});

test('the periods are named inside the trend from 70px tall', () => {
  expect(trendFrame(300, 69)).toEqual({ width: 300, height: 69, named: false, tagged: false });
  expect(trendFrame(300, 70)).toEqual({ width: 300, height: 70, named: true, tagged: false });
});

test('only a tall trend on the answer stage names its highest point, and keeps the room above it', () => {
  expect(trendFrame(900, 150, true).tagged).toBe(true);
  expect(trendFrame(900, 149, true).tagged).toBe(false);
  expect(trendFrame(900, 300).tagged).toBe(false);
  expect(trendPoints([10, 30, 20], trendFrame(900, 250, true)).map((point) => point?.y)).toEqual([170.8, 52, 111.4]);
});

test('the highest point is the first of equals, and a flat series has none', () => {
  expect(peakOf([3, null, 9, 9, 1])).toBe(2);
  expect(peakOf([4, 4, 4])).toBeNull();
  expect(peakOf([null, 4])).toBeNull();
  expect(peakOf([null, null])).toBeNull();
});

test('points run from edge to edge, the highest near the top and the lowest at 40% of the height, so a body stays under it', () => {
  const points = trendPoints([10, 30, 20], trendFrame(106, 107));
  expect(points.map((point) => point?.x)).toEqual([0, 53, 106]);
  // 7px are kept above the highest point for its dot.
  expect(points.map((point) => point?.y)).toEqual([67, 7, 37]);
});

test('a flat series draws through the middle of that band', () => {
  const points = trendPoints([5, 5, 5], trendFrame(106, 107));
  expect(points.map((point) => point?.y)).toEqual([37, 37, 37]);
});

test('a NULL leaves a gap: the path lifts the pen and starts again', () => {
  const frame = trendFrame(106, 107);
  expect(trendPath(trendPoints([10, null, 30, 20], frame))).toMatch(/^M[^M]+M[^M]+L[^M]+$/);
  expect(trendPath(trendPoints([10, 30], frame))).toBe('M0,67L106,7');
});

test('the body under the line stands on the foot, one piece for each run between gaps', () => {
  const points = trendPoints([10, 30, null, 10, 30], trendFrame(100, 107));
  expect(trendMass(points, 107)).toBe('M0,67L25,7L25,107L0,107ZM75,67L100,7L100,107L75,107Z');
});

test('the periods are named at the foot from the first to the last, once the trend is tall enough for them', () => {
  const points = ['a', 'b', 'c', 'd'].map((name) => ({ label: name, shown: name, cell: 1, value: 1 }));
  expect(trendNames(points, trendFrame(600, 100), () => 40)).toEqual([{ name: 'a', x: 34 }, { name: 'b', x: 200 }, { name: 'c', x: 400 }, { name: 'd', x: 566 }]);
  expect(trendNames(points, trendFrame(600, 60), () => 40)).toEqual([]);
});

test('the pointer marks the point under it against the one before, never the first alone', () => {
  const frame = trendFrame(106, 100);
  expect(markedPair(0, frame, 4)).toBe(1);
  expect(markedPair(53, frame, 3)).toBe(1);
  expect(markedPair(80, frame, 3)).toBe(2);
  expect(markedPair(500, frame, 3)).toBe(2);
});

const TIP = { width: 168, height: 105 };
const SCREEN = { width: 1200, height: 800 };
const PLOT = { left: 200, top: 100, width: 600, height: 300 };

test('the tooltip sits after the current point, and before the previous one past 55% of the width', () => {
  expect(tipPlacement({ x: 100, previousX: 80, high: false }, PLOT, TIP, SCREEN)).toEqual({ left: 200 + 100 + 14, top: 108 });
  expect(tipPlacement({ x: 500, previousX: 480, high: false }, PLOT, TIP, SCREEN)).toEqual({ left: 200 + 480 - 14 - 168, top: 108 });
});

test('the tooltip drops to the bottom of the plot when the pair is in its upper half', () => {
  expect(tipPlacement({ x: 100, previousX: 80, high: true }, PLOT, TIP, SCREEN).top).toBe(400 - 8 - 105);
});

test('a plot too low to hold the tooltip has it below, or above where the screen ends first', () => {
  const low = { ...PLOT, top: 300, height: 40 };
  expect(tipPlacement({ x: 100, previousX: 80, high: true }, low, TIP, SCREEN).top).toBe(340 + 8);
  expect(tipPlacement({ x: 100, previousX: 80, high: true }, { ...low, top: 720 }, TIP, SCREEN).top).toBe(720 - 8 - 105);
});

test('when the preferred side has no room for the tooltip the other side is taken', () => {
  // Past 55% it would go before the previous point, but only 106px lie there.
  expect(tipPlacement({ x: 340, previousX: 100, high: false }, { ...PLOT, left: 20 }, TIP, SCREEN).left).toBe(20 + 340 + 14);
});

test('when neither side has room the tooltip is held inside the plot, and a plot narrower than it leaves it on the screen', () => {
  const phone = { left: 14, top: 300, width: 260, height: 200 };
  const screen = { width: 288, height: 600 };
  expect(tipPlacement({ x: 254, previousX: 133, high: false }, phone, TIP, screen).left).toBe(14 + 8);
  expect(tipPlacement({ x: 60, previousX: 40, high: false }, phone, { ...TIP, width: 236 }, screen).left).toBe(14 + 260 - 236 - 8);
  // Half a phone's row: the words go over the card beside it.
  expect(tipPlacement({ x: 20, previousX: 0, high: false }, { ...phone, width: 130 }, TIP, screen).left).toBe(14 + 20 + 14);
});
