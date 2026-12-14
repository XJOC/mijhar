import { expect, test } from 'vitest';

import type { ChartData, Series } from './chartData';
import { isComparison, plotColors } from './palette';

const palette = {
  accent: '#4cb5d5',
  prev: '#6b727d',
  slots: ['#3fa9c9', '#dd7b2e', '#7b93f0', '#c49117', '#e2689a'],
};

function series(name: string): Series {
  return { name, values: [1], money: false, decimals: null };
}

function chart(names: string[], other = false): ChartData {
  return { labels: ['a'], shown: ['a'], series: names.map(series), other };
}

test('one series is the accent', () => {
  expect(plotColors(palette, chart(['total']), 'line')).toEqual(['#4cb5d5']);
  expect(plotColors(palette, chart(['total']), 'bar')).toEqual(['#4cb5d5']);
});

test('several series take the palette slots in order', () => {
  expect(plotColors(palette, chart(['a', 'b', 'c']), 'line')).toEqual(['#3fa9c9', '#dd7b2e', '#7b93f0']);
  expect(plotColors(palette, chart(['a', 'b', 'c', 'd', 'e']), 'area')).toEqual(palette.slots);
});

test('the folded "other" series and the previous period are prev, and take no slot', () => {
  const six = chart(['a', 'b', 'c', 'd', 'e', 'other'], true);
  expect(plotColors(palette, six, 'line')).toEqual([...palette.slots, '#6b727d']);
  expect(plotColors(palette, chart(['total', 'previous_value']), 'line')).toEqual(['#4cb5d5', '#6b727d']);
  expect(plotColors(palette, chart(['a', 'previous_a', 'b']), 'bar')).toEqual(['#3fa9c9', '#6b727d', '#dd7b2e']);
});

test('pie slices follow the same order, with "other" last in prev', () => {
  const slices: ChartData = { labels: ['a', 'b', 'c', 'd', 'e', 'other'], shown: ['a', 'b', 'c', 'd', 'e', 'other'], series: [series('n')], other: true };
  expect(plotColors(palette, slices, 'pie')).toEqual([...palette.slots, '#6b727d']);
  expect(plotColors(palette, { ...slices, labels: ['a'], other: false }, 'pie')).toEqual(['#4cb5d5']);
});

test('a comparison column is named like the KPI previous value', () => {
  expect(isComparison('previous_value')).toBe(true);
  expect(isComparison('Previous_total')).toBe(true);
  expect(isComparison('value')).toBe(false);
  expect(isComparison('total_previous')).toBe(false);
});

test('the extended pie palette keeps the original slots and reserves grey for Other', () => {
  const labels = Array.from({ length: 13 }, (_, i) => String(i));
  const colors = plotColors(palette, { ...chart(['n'], true), labels }, 'pie');
  expect(colors.slice(0, 5)).toEqual(palette.slots);
  expect(new Set(colors).size).toBe(13);
  expect(colors.at(-1)).toBe(palette.prev);
});
