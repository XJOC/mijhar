import { expect, test } from 'vitest';

import { endPlace, leaning, onBody } from './plotWords';

const room = { chartWidth: 500, floor: 200, font: 12, taken: null };

test('the last value stands under its point when the line falls to it, above when it rises or runs level', () => {
  expect(endPlace(100, 60, 70, room)).toEqual({ y: 122, left: 500 - 14 - 70, width: 70 });
  expect(endPlace(100, 140, 70, room).y).toBe(87);
  expect(endPlace(100, 100, 70, room).y).toBe(87);
});

test("the last value takes the other side when the peak's words or the foot are on its own", () => {
  expect(endPlace(100, 140, 70, { ...room, taken: { left: 420, y: 87, width: 70 } }).y).toBe(122);
  expect(endPlace(190, 60, 70, room).y).toBe(177);
});

test('a word over a solid area takes the colour that is read on it', () => {
  const at = { left: 430, width: 56, y: 170 };
  // A last week that has hardly begun: the word stands above its point and on the body of the weeks before.
  expect(onBody([{ x: 460, y: 60 }, { x: 480, y: 62 }, { x: 500, y: 190 }], at, 12)).toBe(false);
  expect(onBody([{ x: 440, y: 58 }, { x: 460, y: 60 }, { x: 480, y: 62 }, { x: 500, y: 190 }], at, 12)).toBe(true);
  expect(onBody([{ x: 400, y: 200 }, { x: 500, y: 190 }], at, 12)).toBe(false);
});

test('the words of a mark on a slope lean to its open side, those of a peak or a valley stay over it', () => {
  // Canvas heights grow downwards.
  expect(leaning([{ y: 20 }, { y: 60 }, { y: 90 }], 1)).toBe(1);
  expect(leaning([{ y: 90 }, { y: 60 }, { y: 20 }], 1)).toBe(-1);
  expect(leaning([{ y: 90 }, { y: 20 }, { y: 60 }], 1)).toBe(0);
  expect(leaning([{ y: 20 }, { y: 90 }, { y: 60 }], 1)).toBe(0);
  expect(leaning([{ y: 20 }, { y: 60 }], 0)).toBe(0);
});
