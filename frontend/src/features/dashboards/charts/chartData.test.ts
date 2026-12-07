import { expect, test } from 'vitest';

import type { Cell, QueryResult } from '../../../api/types';
import { t } from '../../../i18n';
import { toChartData } from './chartData';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const sales = result(
  ['month', 'orders', 'revenue'],
  [
    ['2024-01', 10, '1500.50'],
    ['2024-02', 12, '1800.00'],
  ],
);

test('one series', () => {
  expect(toChartData(sales, { x: 'month', y: ['orders'] }, 'bar')).toEqual({
    ok: true,
    data: { labels: ['2024-01', '2024-02'], series: [{ name: 'orders', values: [10, 12] }] },
  });
});

test('several series in the order of y, numbers sent as text converted', () => {
  expect(toChartData(sales, { x: 'month', y: ['revenue', 'orders'] }, 'line')).toEqual({
    ok: true,
    data: {
      labels: ['2024-01', '2024-02'],
      series: [
        { name: 'revenue', values: [1500.5, 1800] },
        { name: 'orders', values: [10, 12] },
      ],
    },
  });
});

test('NULL values leave gaps and a NULL label is marked', () => {
  const withNulls = result(
    ['day', 'n'],
    [
      [null, 3],
      ['2024-01-02', null],
      ['2024-01-03', 'n/a'],
    ],
  );
  expect(toChartData(withNulls, { x: 'day', y: ['n'] }, 'area')).toEqual({
    ok: true,
    data: { labels: [t('value.null'), '2024-01-02', '2024-01-03'], series: [{ name: 'n', values: [3, null, null] }] },
  });
});

test('number labels on the x axis are written without grouping', () => {
  const years = result(['year', 'n'], [[2024, 1]]);
  expect(toChartData(years, { x: 'year', y: ['n'] }, 'bar')).toMatchObject({
    ok: true,
    data: { labels: ['2024'] },
  });
});

test('a missing x or y column is reported by name', () => {
  expect(toChartData(sales, { x: 'week', y: ['orders'] }, 'bar')).toEqual({
    ok: false,
    problem: { kind: 'missing_column', column: 'week' },
  });
  expect(toChartData(sales, { x: 'month', y: ['orders', 'profit'] }, 'line')).toEqual({
    ok: false,
    problem: { kind: 'missing_column', column: 'profit' },
  });
});

test('no x column or no y column is reported', () => {
  const noAxis = { ok: false, problem: { kind: 'no_axis' } };
  expect(toChartData(sales, { x: null, y: ['orders'] }, 'bar')).toEqual(noAxis);
  expect(toChartData(sales, { x: 'month', y: [] }, 'bar')).toEqual(noAxis);
});

test('an empty result is empty once the configuration is valid', () => {
  const empty = result(['month', 'orders'], []);
  expect(toChartData(empty, { x: 'month', y: ['orders'] }, 'bar')).toEqual({
    ok: false,
    problem: { kind: 'empty' },
  });
  expect(toChartData(empty, { x: 'month', y: ['revenue'] }, 'bar')).toEqual({
    ok: false,
    problem: { kind: 'missing_column', column: 'revenue' },
  });
});

test('pie takes one value column', () => {
  expect(toChartData(sales, { x: 'month', y: ['orders'] }, 'pie')).toEqual({
    ok: true,
    data: { labels: ['2024-01', '2024-02'], series: [{ name: 'orders', values: [10, 12] }] },
  });
  expect(toChartData(sales, { x: 'month', y: ['orders', 'revenue'] }, 'pie')).toEqual({
    ok: false,
    problem: { kind: 'pie_multiple_values' },
  });
});

test('DECIMAL values sent as text draw the same values as numbers', () => {
  const visual = { x: 'item', y: ['price'] };
  const asText = result(['item', 'price'], [['a', '47.10'], ['b', '0.00'], ['c', '-0.50'], ['d', '1234567.89']]);
  const asNumbers = result(['item', 'price'], [['a', 47.1], ['b', 0], ['c', -0.5], ['d', 1234567.89]]);
  expect(toChartData(asText, visual, 'bar')).toEqual(toChartData(asNumbers, visual, 'bar'));
  expect(toChartData(asText, visual, 'line')).toEqual({
    ok: true,
    data: { labels: ['a', 'b', 'c', 'd'], series: [{ name: 'price', values: [47.1, 0, -0.5, 1234567.89] }] },
  });
});
