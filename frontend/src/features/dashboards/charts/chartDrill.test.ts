import type { ActiveElement, Chart, ChartEvent } from 'chart.js';
import { expect, test, vi } from 'vitest';

import { drillOptions } from './chartDrill';

interface Box { x: number; y: number; base?: number; width?: number }

/** What a click at a place picks, over elements of one label drawn at `boxes`, one per series. */
function picked(boxes: Box[], values: (number | null)[], x: number, y: number): unknown {
  const pick = vi.fn();
  const hits = boxes.map((box, datasetIndex) => ({ datasetIndex, index: 2, element: { getProps: () => box } })) as unknown as ActiveElement[];
  const chart = {
    canvas: {}, data: { datasets: values.map((value) => ({ data: [0, 0, value] })) }, getElementsAtEventForMode: () => hits,
  } as unknown as Chart;
  const options = drillOptions({ clickable: () => true, pick, lit: null, series: boxes.length }, false);
  options.onClick?.({ native: {}, x, y } as ChartEvent, [], chart);
  return pick.mock.calls[0]?.[0];
}

test('columns side by side answer to the one the pointer is over or nearest to', () => {
  const columns = [{ x: 10, y: 50, base: 100, width: 10 }, { x: 22, y: 80, base: 100, width: 10 }];
  expect(picked(columns, [5, 2], 11, 20)).toBe(4);
  // Above the short column, level with the tall one beside it.
  expect(picked(columns, [5, 2], 22, 60)).toBe(5);
});

test('a pile answers with the part under the pointer, and above it with its top', () => {
  const pile = [{ x: 10, y: 60, base: 100, width: 10 }, { x: 10, y: 20, base: 60, width: 10 }];
  expect(picked(pile, [4, 4], 10, 90)).toBe(4);
  expect(picked(pile, [4, 4], 10, 30)).toBe(5);
  expect(picked(pile, [4, 4], 10, 5)).toBe(5);
});

test('lines answer with the nearest point, never with a series that has no value there', () => {
  const lines = [{ x: 10, y: 20 }, { x: 10, y: 80 }];
  expect(picked(lines, [4, 1], 14, 70)).toBe(5);
  expect(picked(lines, [4, null], 14, 70)).toBe(4);
  expect(picked(lines, [null, null], 14, 70)).toBeUndefined();
});
