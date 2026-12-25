import { expect, test } from 'vitest';

import { rowWindow, scrolledTo } from './DataTableWindow';

const viewport = { offset: 0, height: 360, rowHeight: 36 };

test('at the top it draws the rows in view and the overscan below', () => {
  expect(rowWindow(viewport, 10_000, 5)).toEqual({ first: 0, last: 15, before: 0, after: 9_985 * 36 });
});

test('scrolled down it draws the overscan on both sides', () => {
  expect(rowWindow({ ...viewport, offset: 3_600 }, 10_000, 5)).toEqual({
    first: 95,
    last: 115,
    before: 95 * 36,
    after: 9_885 * 36,
  });
});

test('a part-visible row at either edge is drawn', () => {
  expect(rowWindow({ ...viewport, offset: 18 }, 100, 0)).toMatchObject({ first: 0, last: 11 });
});

test('at the bottom it stops at the last row', () => {
  expect(rowWindow({ ...viewport, offset: 3_240 }, 100, 5)).toEqual({ first: 85, last: 100, before: 85 * 36, after: 0 });
});

test('fewer rows than the view draws them all', () => {
  expect(rowWindow(viewport, 3, 5)).toEqual({ first: 0, last: 3, before: 0, after: 0 });
});

test('no rows, or a row height not measured yet, draws nothing', () => {
  expect(rowWindow(viewport, 0, 5)).toEqual({ first: 0, last: 0, before: 0, after: 0 });
  expect(rowWindow({ ...viewport, rowHeight: 0 }, 100, 5)).toEqual({ first: 0, last: 0, before: 0, after: 0 });
});

test('an offset past the end, as while rows shrink, draws nothing and keeps no space', () => {
  expect(rowWindow({ ...viewport, offset: 100_000 }, 100, 5)).toEqual({ first: 100, last: 100, before: 3_600, after: 0 });
});

test('a scroll that draws the same rows keeps the old view, so nothing is drawn again', () => {
  const prev = { ...viewport, offset: 3_600 };
  expect(scrolledTo({ ...prev }, 10_000, 5)(prev)).toBe(prev);
  // Half a row past the top still shows the same rows on both sides of the overscan.
  const inside = { ...viewport, offset: 3_610 };
  expect(scrolledTo({ ...viewport, offset: 3_620 }, 10_000, 5)(inside)).toBe(inside);
});

test('a scroll that reaches another row takes the new view', () => {
  const prev = { ...viewport, offset: 3_600 };
  const next = { ...viewport, offset: 3_636 };
  expect(scrolledTo(next, 10_000, 5)(prev)).toBe(next);
});

test('a new height or row height always takes the new view', () => {
  const taller = { ...viewport, height: 361 };
  expect(scrolledTo(taller, 3, 5)(viewport)).toBe(taller);
  const roomier = { ...viewport, rowHeight: 44 };
  expect(scrolledTo(roomier, 3, 5)(viewport)).toBe(roomier);
});
