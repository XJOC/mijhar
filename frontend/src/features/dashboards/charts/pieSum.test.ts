import { expect, test } from 'vitest';

import type { QueryResult } from '../../../api/types';
import { toChartData, type ChartData } from './chartData';
import { pieSum } from './pieSum';

function slices(values: (number | null)[]): ChartData {
  const labels = values.map((_, index) => `s${index}`);
  return { labels, shown: labels, series: [{ name: 'v', values, money: false, decimals: null }], other: false };
}

test('the total is the sum of the drawn slices', () => {
  expect(pieSum(slices([1, 2, 3]))).toBe(6);
});

test('a NULL slice is not drawn, so it adds nothing', () => {
  expect(pieSum(slices([5, null, 7]))).toBe(12);
});

test('numeric text counts the way the chart draws it', () => {
  const result: QueryResult = { columns: ['k', 'v'], rows: [['a', '10.50'], ['b', '4.25'], ['c', null]], truncated: false };
  const built = toChartData(result, { x: 'k', y: ['v'], money: [] }, 'pie');
  expect(built.ok).toBe(true);
  if (built.ok) {
    expect(pieSum(built.data)).toBe(14.75);
  }
});

test('no series, no total', () => {
  expect(pieSum({ labels: [], shown: [], series: [], other: false })).toBeNull();
});
