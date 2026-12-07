import { expect, test } from 'vitest';

import { readTip, sameTip } from './tooltip';

function model(caretX: number, raws: unknown[]) {
  return {
    opacity: 1,
    caretX,
    caretY: 80,
    dataPoints: raws.map((raw, index) => ({ datasetIndex: index, dataIndex: 3, raw })),
  };
}

test('an axis tooltip sits at the top of the plot and flips past 55% of the width', () => {
  expect(readTip(model(100, [1200, null]), 400, 24, false)).toEqual({
    points: [
      { series: 0, index: 3, value: 1200 },
      { series: 1, index: 3, value: null },
    ],
    x: 100,
    y: 24,
    flip: false,
    centred: false,
  });
  expect(readTip(model(260, [1]), 400, 24, false)?.flip).toBe(true);
});

test('a pie tooltip is centred on its slice, and a hidden one is null', () => {
  expect(readTip(model(100, [5]), 400, 24, true)).toMatchObject({ y: 80, centred: true });
  expect(readTip({ ...model(100, [5]), opacity: 0 }, 400, 24, false)).toBeNull();
});

test('the same place and points keep the shown tooltip', () => {
  const tip = readTip(model(100, [1, 2]), 400, 24, false);
  expect(sameTip(tip, readTip(model(100, [9, 9]), 400, 24, false))).toBe(true);
  expect(sameTip(tip, readTip(model(101, [1, 2]), 400, 24, false))).toBe(false);
  expect(sameTip(tip, null)).toBe(false);
  expect(sameTip(null, null)).toBe(true);
});
