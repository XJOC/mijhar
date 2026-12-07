import { describe, expect, test } from 'vitest';

import { readTip, sameTip, tipLeft } from './tooltip';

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
    box: 400,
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

describe('the tooltip stays whole inside the card', () => {
  // A phone card is about 340px wide and a seven-series tooltip about 150px.
  function placed(box: number, share: number, width: number) {
    const tip = readTip(model(box * share, [1]), box, 24, false);
    if (tip === null) {
      throw new Error('no tooltip');
    }
    return tipLeft(tip, width);
  }

  test.each([
    [340, 0.1, 150, 46],
    [340, 0.46, 150, 168.4],
    [340, 0.9, 150, 144],
    [1100, 0.1, 150, 122],
    [1100, 0.46, 150, 518],
    [1100, 0.9, 150, 828],
  ])('a %ipx card at %f of its width', (box, share, width, left) => {
    expect(placed(box, share, width)).toBeCloseTo(left);
  });

  test.each([0.1, 0.3, 0.46, 0.5, 0.56, 0.7, 0.9, 1])('a 200px tooltip in a 340px card at %f of the width', (share) => {
    const left = placed(340, share, 200);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + 200).toBeLessThanOrEqual(340);
  });

  test('before 55% with no room after the crosshair, it goes before it', () => {
    // x = 183.6: 195.6 + 150 runs past 340, and 183.6 - 12 - 150 = 21.6 fits.
    expect(placed(340, 0.54, 150)).toBeCloseTo(21.6);
  });

  test('a tooltip wider than the card starts at its left edge', () => {
    expect(placed(120, 0.5, 200)).toBe(0);
  });
});
