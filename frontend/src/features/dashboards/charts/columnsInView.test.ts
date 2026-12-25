import { expect, test } from 'vitest';

import { columnsInView, cutColumns, step } from './columnsInView';

/** Five columns of 80 pixels after names of 100, scrolled by `by`. */
function columns(by = 0) {
  return Array.from({ length: 5 }, (_, index) => ({ start: 100 + index * 80 - by, end: 180 + index * 80 - by }));
}

test('only a column that can be read between the names and the totals is in view', () => {
  expect(columnsInView(columns(), 100, 380)).toEqual({ first: 0, last: 2, from: 100, to: 380 });
  // Scrolled, one has gone under the names and another shows on the far side.
  expect(columnsInView(columns(100), 100, 380)).toEqual({ first: 2, last: 3, from: 100, to: 380 });
});

test('a column whose own room alone is covered still says everything', () => {
  expect(columnsInView(columns(8), 100, 334)).toEqual({ first: 0, last: 2, from: 100, to: 334 });
  expect(columnsInView(columns(12), 100, 334)).toEqual({ first: 1, last: 2, from: 100, to: 334 });
});

test('nothing is said of a table that fits, or that has no room for a single column', () => {
  expect(columnsInView(columns(), 100, 500)).toBeNull();
  expect(columnsInView(columns(), 100, 160)).toBeNull();
});

test('what shows of the columns cut at either edge is what dissolves there', () => {
  expect(cutColumns(columns(), columnsInView(columns(), 100, 380))).toEqual({ start: 0, end: 40 });
  // One has gone half under the names, and the one ahead shows three quarters of itself.
  expect(cutColumns(columns(40), columnsInView(columns(40), 100, 360))).toEqual({ start: 40, end: 60 });
  expect(cutColumns(columns(), null)).toEqual({ start: 0, end: 0 });
});

test('a step ahead puts the first column that is not whole beside the names, a step back beside the totals', () => {
  expect(step('end', columns(), 100, 380)).toBe(240);
  // Scrolled by 100, the second column ends at 160, and goes back to end where the totals start.
  expect(step('start', columns(100), 100, 380)).toBe(160 - 380);
  // The edge falls right between two columns, as it does on a phone.
  expect(step('end', columns(), 100, 340)).toBe(240);
});

test('a column wider than the view is passed one view at a time, whatever comes after it', () => {
  const wide = [{ start: 0, end: 420 }, { start: 420, end: 500 }];
  expect(step('end', wide, 0, 334)).toBe(334);
  expect(step('end', wide.slice(0, 1), 0, 334)).toBe(334);
  expect(step('start', [{ start: -420, end: 0 }, { start: 0, end: 80 }], 0, 334)).toBe(-334);
});
