import { expect, test } from 'vitest';

import type { ChartData } from './chartData';
import { needsUnit, plotFace } from './plotFace';

// Ten pixels a character, so widths are easy to read.
const width = (text: string) => text.length * 10;
const room = { width: 400, height: 200 };

function data(values: (number | null)[], names = ['a', 'b'], money = false): ChartData {
  return { labels: names, shown: names, series: [{ name: 'x', values, money, decimals: null }], other: false };
}

const LONG = ['abcdefghij', 'klmnopqrst'];

test('columns carry the value above and the name in their foot', () => {
  expect(plotFace(data([80, 100]), 'bar', room, width)).toBe('flat');
});

test('a column too short to hold its name has the names below', () => {
  expect(plotFace(data([1, 100]), 'bar', room, width)).toBe('flat-under');
});

test('names wider than their columns read up them', () => {
  expect(plotFace(data([80, 100], LONG), 'bar', { width: 200, height: 200 }, width)).toBe('upright');
});

test('columns with no room for words keep their axes', () => {
  expect(plotFace(data([80, 100]), 'bar', { width: 30, height: 200 }, width)).toBe('axes');
  expect(plotFace(data([80, 100], LONG), 'bar', { width: 200, height: 100 }, width)).toBe('axes');
});

test('an area, or a line that reaches down to half of its highest, is a body named at its foot', () => {
  expect(plotFace(data([80, 100]), 'area', room, width)).toBe('body');
  expect(plotFace(data([40, 100]), 'line', room, width)).toBe('body');
});

test('a body too low to hold its names has them below', () => {
  expect(plotFace(data([1, 100]), 'line', room, width)).toBe('body-under');
});

test('a line that stays above half of its highest keeps its axis', () => {
  expect(plotFace(data([80, 100]), 'line', room, width)).toBe('axes');
});

test('several series, a negative value, a small box, an unmeasured one and a pie keep their axes', () => {
  const two = data([80, 100]);
  expect(plotFace({ ...two, series: [...two.series, ...two.series] }, 'bar', room, width)).toBe('axes');
  expect(plotFace(data([-5, 100]), 'bar', room, width)).toBe('axes');
  expect(plotFace(data([40, 100]), 'area', { width: 200, height: 200 }, width)).toBe('axes');
  expect(plotFace(data([40, 100]), 'area', null, width)).toBe('axes');
  expect(plotFace(data([40, 100]), 'pie', room, width)).toBe('axes');
});

test('money needs its unit beside the plot only where no written value carries the symbol', () => {
  const money = data([80, 100], ['a', 'b'], true);
  expect(needsUnit(money, 'bar', 'upright')).toBe(true);
  expect(needsUnit(money, 'bar', 'axes')).toBe(true);
  expect(needsUnit(money, 'bar', 'flat')).toBe(false);
  expect(needsUnit(money, 'line', 'axes')).toBe(false);
  expect(needsUnit({ ...money, series: [...money.series, ...money.series] }, 'line', 'axes')).toBe(true);
  expect(needsUnit(data([80, 100]), 'bar', 'upright')).toBe(false);
});
