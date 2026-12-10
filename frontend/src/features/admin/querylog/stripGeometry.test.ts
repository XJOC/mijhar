import { expect, test } from 'vitest';

import type { RunTick } from '../../../api/queryLog';
import { columnOf, editColumn, indexAt, LARGE, SMALL, tickHeight } from './stripGeometry';

test('a tick is as tall as its time against the limit, with a floor', () => {
  expect(tickHeight(false, 5000, 10_000, SMALL)).toBe(12);
  expect(tickHeight(false, 20_000, 10_000, LARGE)).toBe(64);
  expect(tickHeight(false, 3, 10_000, SMALL)).toBe(4);
});

test('a quick failure still reads as one, under the half-limit line', () => {
  expect(tickHeight(true, 3, 10_000, SMALL)).toBeCloseTo(9.6);
  expect(tickHeight(true, 3, 10_000, SMALL)).toBeLessThan(SMALL.height / 2);
});

test('a short strip sits at the newest end, and a point finds its run', () => {
  expect(columnOf(0, 3)).toBe(37);
  expect(indexAt(0.99, 3)).toBe(2);
  expect(indexAt(0.5, 3)).toBeNull();
  expect(indexAt(0, 40)).toBe(0);
  expect(indexAt(1, 40)).toBe(39);
});

test('the edit line stands between the two runs around the edit', () => {
  const strip: RunTick[] = [1, 2, 3].map((hour) => [hour, `2026-12-10 0${String(hour)}:00:00`, 'ok', 5]);
  expect(editColumn(strip, '2026-12-10 01:30:00')).toBe(38);
  expect(editColumn(strip, '2026-12-09 00:00:00')).toBeNull();
  expect(editColumn(strip, '2026-12-10 04:00:00')).toBeNull();
  expect(editColumn(strip, null)).toBeNull();
});
