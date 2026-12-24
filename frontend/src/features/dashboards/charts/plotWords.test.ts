import { expect, test } from 'vitest';

import { endPlace, footPlaces } from './plotWords';

const WIDTH = 80;

/** `count` points spread over a plot `plot` pixels wide, each with a name 80px wide. */
function places(count: number, plot: number) {
  const xs = Array.from({ length: count }, (_, index) => (index * plot) / Math.max(count - 1, 1));
  return footPlaces(xs, xs.map(() => WIDTH), 0, plot);
}

test.each([
  [24, 560],
  [12, 560],
  [7, 330],
  [24, 260],
  [2, 220],
])('the first and the last period are named, inside the plot, and no two names touch (%s points, %spx)', (count, plot) => {
  const named = places(count, plot);
  expect(named[0]?.index).toBe(0);
  expect(named.at(-1)?.index).toBe(count - 1);
  expect(named[0]?.left).toBeGreaterThanOrEqual(0);
  expect((named.at(-1)?.left ?? 0) + WIDTH).toBeLessThanOrEqual(plot);
  named.slice(1).forEach((place, at) => expect(place.left - ((named[at]?.left ?? 0) + WIDTH)).toBeGreaterThanOrEqual(16));
});

test('as many are named between the ends as fit, each under its own point', () => {
  expect(places(7, 900).map((place) => place.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(places(3, 560)[1]).toEqual({ index: 1, left: 280 - WIDTH / 2 });
});

test('a plot with no room for both ends names the last', () => {
  expect(places(5, 150).map((place) => place.index)).toEqual([4]);
});

test('the names stand an equal step apart from the first point, then the last', () => {
  // Every second name would touch the first, held at its end, so it is every third; the one against the last gives way.
  const indexes = places(24, 1152).map((place) => place.index);
  expect(indexes).toEqual([0, 3, 6, 9, 12, 15, 18, 23]);
});

const room = { chartWidth: 500, floor: 200, font: 12, taken: null };

test('the last value stands under its point when the line falls to it, above when it rises or runs level', () => {
  expect(endPlace(100, 60, 70, room)).toMatchObject({ under: true, y: 122, left: 500 - 14 - 70 });
  expect(endPlace(100, 140, 70, room)).toMatchObject({ under: false, y: 87 });
  expect(endPlace(100, 100, 70, room).under).toBe(false);
});

test("the last value takes the other side when the peak's words or the foot are on its own", () => {
  expect(endPlace(100, 140, 70, { ...room, taken: { left: 420, y: 87, width: 70 } }).under).toBe(true);
  expect(endPlace(190, 60, 70, room).under).toBe(false);
});
