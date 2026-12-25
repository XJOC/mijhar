import { expect, test } from 'vitest';

import { formatDateLabels } from './dates';
import { footNames, plotFoot } from './foot';

const WIDTH = 80;
const measure = () => WIDTH;

/** `count` points spread from edge to edge over a plot `plot` pixels wide, each with a name 80px wide that is its index. */
function named(count: number, plot: number) {
  const labels = Array.from({ length: count }, (_, index) => String(index));
  return footNames(plotFoot(labels, labels), (at) => (at * plot) / Math.max(count - 1, 1), measure, 0, plot);
}

/** `count` dates `step` days apart that end on `last`. */
function dates(last: string, count: number, step = 1): string[] {
  const end = Date.parse(last);
  return Array.from({ length: count }, (_, index) => new Date(end - (count - 1 - index) * step * 86_400_000).toISOString().slice(0, 10));
}

test.each([
  [24, 560],
  [12, 560],
  [7, 330],
  [24, 260],
  [2, 220],
])('the first and the last period are named, inside the plot, and no two names touch (%s points, %spx)', (count, plot) => {
  const names = named(count, plot);
  expect(names[0]).toEqual({ name: '0', x: 14 + WIDTH / 2 });
  expect(names.at(-1)).toEqual({ name: String(count - 1), x: plot - 14 - WIDTH / 2 });
  names.slice(1).forEach(({ x }, at) => expect(x - (names[at]?.x ?? 0)).toBeGreaterThanOrEqual(WIDTH + 16));
});

test('as many are named between the ends as fit, each under its own point', () => {
  expect(named(7, 900).map(({ name }) => name)).toEqual(['0', '1', '2', '3', '4', '5', '6']);
  expect(named(3, 560)[1]).toEqual({ name: '1', x: 280 });
});

test('the names between the ends stand an equal step apart, centred, so both ends keep the same distance', () => {
  expect(named(24, 1152).map(({ name }) => name)).toEqual(['0', '4', '7', '10', '13', '16', '19', '23']);
  expect(named(24, 360).map(({ name }) => name)).toEqual(['0', '12', '23']);
});

test('columns, whose first stands inside the plot, are named an equal step apart back from the last', () => {
  const labels = Array.from({ length: 12 }, (_, index) => String(index));
  // Beside an axis the names may reach the plot's very ends.
  const columns = footNames(plotFoot(labels, labels), (at) => (at + 0.5) * 90, measure, -14, 1094);
  expect(columns.map(({ name }) => name)).toEqual(['1', '3', '5', '7', '9', '11']);
});

test('a plot with no room for both ends names the last, and one narrower than a name none', () => {
  expect(named(5, 150).map(({ name }) => name)).toEqual(['4']);
  expect(named(5, 90)).toEqual([]);
});

test('days that run over several months are named by the months, each in the middle of its own', () => {
  const days = dates('2026-12-24', 183);
  const foot = plotFoot(days, formatDateLabels(days));
  const across = (plot: number) => footNames(foot, (at) => (at * plot) / 182, () => 40, 0, plot);
  // July is the 31 days after the six of June, which are named only where the others leave them room.
  expect(across(1820)).toMatchObject([{ name: 'يونيو', x: 34 }, { name: 'يوليو', x: 210 }, { name: 'أغسطس' }, { name: 'سبتمبر' }, { name: 'أكتوبر' }, { name: 'نوفمبر' }, { name: 'ديسمبر' }]);
  expect(across(460).map(({ name }) => name)).toEqual(['يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']);
  // On a phone they thin between the first whole month and the last.
  expect(across(300).map(({ name }) => name)).toEqual(['يوليو', 'أكتوبر', 'ديسمبر']);
});

test('the last month is named also where the plot shows only its first days', () => {
  const days = dates('2026-12-06', 183);
  const foot = plotFoot(days, formatDateLabels(days));
  const across = (plot: number) => footNames(foot, (at) => (at * plot) / 182, () => 40, 0, plot);
  expect(across(300).map(({ name }) => name)).toEqual(['يونيو', 'سبتمبر', 'ديسمبر']);
  expect(across(300).at(-1)?.x).toBe(300 - 14 - 20);
});

test('a year of weeks says the month it starts with, whatever the width', () => {
  const weeks = dates('2026-12-27', 52, 7);
  const foot = plotFoot(weeks, formatDateLabels(weeks));
  for (const plot of [362, 700, 1000, 1200]) {
    const names = footNames(foot, (at) => (at * plot) / 51, () => 44, 0, plot).map(({ name }) => name);
    expect([names[0], names.at(-1)]).toEqual(['يناير', 'ديسمبر']);
  }
});

test('the days of two months keep their own names', () => {
  const weeks = dates('2026-12-13', 7, 7);
  const foot = plotFoot(weeks, formatDateLabels(weeks));
  expect(foot.points).toBe(true);
  expect(foot.labels.map(({ name }) => name)).toEqual(formatDateLabels(weeks));
});
