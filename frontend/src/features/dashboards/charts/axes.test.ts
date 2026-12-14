import { expect, test } from 'vitest';

import type { Cell, ChartType, QueryResult, VisualConfig } from '../../../api/types';
import { isNumericColumn, resolveAxes } from './axes';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const blank: VisualConfig = { x: null, y: [], money: [] };

const sales = result(
  ['city', 'orders', 'revenue'],
  [
    ['الرياض', 10, '1500.50'],
    ['جدة', 12, '1800.00'],
  ],
);

function picked(from: QueryResult, type: ChartType, visual: VisualConfig = blank) {
  const { x, y } = resolveAxes(from, type, visual);
  return { x, y };
}

test('the first text column is x and the numeric columns after it are y', () => {
  expect(picked(sales, 'bar')).toEqual({ x: 'city', y: ['orders', 'revenue'] });
});

test('x is the first text column even when numeric columns come before it', () => {
  const late = result(['orders', 'city', 'revenue'], [[10, 'جدة', 4]]);
  expect(picked(late, 'line')).toEqual({ x: 'city', y: ['orders', 'revenue'] });
});

test('a result of numbers only takes its first column as x and the rest as y', () => {
  const numbers = result(['a', 'b', 'c'], [[1, 2, 3]]);
  expect(picked(numbers, 'area')).toEqual({ x: 'a', y: ['b', 'c'] });
});

test('DECIMAL text is a number, and so is a column with NULLs among its numbers', () => {
  const amounts = result(['month', 'total', 'refunds'], [['2026-11', '44906.00', null], ['2026-12', '47.10', 3]]);
  expect(picked(amounts, 'bar')).toEqual({ x: 'month', y: ['total', 'refunds'] });
});

test('a date as text is not a number, and neither is a code with a leading zero', () => {
  const dated = result(['day', 'phone', 'n'], [['2026-12-01', '0501234567', 4]]);
  expect(picked(dated, 'line')).toEqual({ x: 'day', y: ['n'] });
});

test('a column with one text cell among numbers is text', () => {
  const mixed = result(['id', 'n'], [[1, 5], [2, 'n/a'], [3, 7]]);
  expect(picked(mixed, 'bar')).toEqual({ x: 'n', y: ['id'] });
});

test('at most five value columns', () => {
  const wide = result(['k', 'a', 'b', 'c', 'd', 'e', 'f'], [['x', 1, 2, 3, 4, 5, 6]]);
  expect(picked(wide, 'line')).toEqual({ x: 'k', y: ['a', 'b', 'c', 'd', 'e'] });
  expect(picked(wide, 'hbar').y).toEqual(['a', 'b', 'c', 'd', 'e']);
  expect(picked(wide, 'combo').y).toEqual(['a', 'b', 'c', 'd', 'e']);
});

test.each<ChartType>(['pie', 'funnel'])('%s takes one value column', (type) => {
  expect(picked(sales, type)).toEqual({ x: 'city', y: ['orders'] });
});

test('a KPI over a series takes one value column, and a single KPI reads no axes', () => {
  const months = result(['month', 'a', 'b'], [['2026-12', 1, 2]]);
  expect(picked(months, 'kpi', { ...blank, kpi_mode: 'series' })).toEqual({ x: 'month', y: ['a'] });
  expect(picked(months, 'kpi')).toEqual({ x: null, y: [] });
  expect(resolveAxes(months, 'kpi', blank)).toMatchObject({ autoX: false, autoY: false });
});

test('a gauge and a progress bar take the first numeric column and no x', () => {
  const one = result(['score'], [[72]]);
  expect(picked(one, 'gauge')).toEqual({ x: null, y: ['score'] });
  expect(picked(one, 'progress')).toEqual({ x: null, y: ['score'] });
  expect(picked(sales, 'gauge')).toEqual({ x: null, y: ['orders'] });
});

test('a progress bar with its goal in a column does not take that column as its value', () => {
  const rows = result(['target', 'sales'], [[500, 431]]);
  expect(picked(rows, 'progress', { ...blank, goal: { column: 'target' } })).toEqual({ x: null, y: ['sales'] });
  expect(picked(rows, 'progress', { ...blank, goal: { value: '500' } })).toEqual({ x: null, y: ['target'] });
});

test('a table reads no axes', () => {
  expect(picked(sales, 'table')).toEqual({ x: null, y: [] });
});

test('no numeric column leaves y empty, and a single column of numbers leaves y empty too', () => {
  expect(picked(result(['a', 'b'], [['p', 'q']]), 'bar')).toEqual({ x: 'a', y: [] });
  expect(picked(result(['a'], [[1]]), 'bar')).toEqual({ x: 'a', y: [] });
  expect(picked(result(['a'], [['p']]), 'gauge')).toEqual({ x: null, y: [] });
});

test('an empty result picks nothing', () => {
  expect(picked(result(['city', 'orders'], []), 'bar')).toEqual({ x: null, y: [] });
});

test('a saved x stays and the value columns are picked without it', () => {
  const axes = resolveAxes(sales, 'bar', { ...blank, x: 'orders' });
  expect(axes).toEqual({ x: 'orders', y: ['revenue'], autoX: false, autoY: true });
});

test('saved value columns stay and x is picked without them', () => {
  const axes = resolveAxes(sales, 'bar', { ...blank, y: ['revenue'] });
  expect(axes).toEqual({ x: 'city', y: ['revenue'], autoX: true, autoY: false });
  const numbers = result(['a', 'b'], [[1, 2]]);
  expect(picked(numbers, 'bar', { ...blank, y: ['a'] })).toEqual({ x: 'b', y: ['a'] });
});

test('two saved axes are never changed, not even to ones the result lacks', () => {
  const saved: VisualConfig = { x: 'week', y: ['gone'], money: [] };
  expect(resolveAxes(sales, 'bar', saved)).toEqual({ x: 'week', y: ['gone'], autoX: false, autoY: false });
  expect(resolveAxes(sales, 'pie', { ...blank, x: 'city', y: ['orders', 'revenue'] }).y).toEqual(['orders', 'revenue']);
});

test('the pick says which axes it made', () => {
  expect(resolveAxes(sales, 'bar', blank)).toMatchObject({ autoX: true, autoY: true });
  expect(resolveAxes(result(['a'], [['p']]), 'bar', blank)).toMatchObject({ autoX: true, autoY: false });
  expect(resolveAxes(result([], []), 'bar', blank)).toMatchObject({ autoX: false, autoY: false });
});

test('a column is scanned to its first cell that is not a number, and a result is scanned once', () => {
  let reads = 0;
  const counted = (cells: Cell[]): Cell[] =>
    new Proxy(cells, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) {
          reads += 1;
        }
        return Reflect.get(target, key, receiver);
      },
    });
  const rows = result(['text', 'n'], [counted(['a', 1]), counted(['b', 2]), counted([3, 'c']), counted([4, 5])]);
  expect(isNumericColumn(rows, 0)).toBe(false);
  expect(reads).toBe(1);
  reads = 0;
  expect(picked(rows, 'bar')).toEqual({ x: 'text', y: [] });
  // The text column was read once above; the other stops at its third cell, the first that is not a number.
  expect(reads).toBe(3);
  picked(rows, 'line');
  picked(rows, 'pie');
  expect(reads).toBe(3);
});

test.each(['id', 'ID', 'region_id', 'group_ID'])('a pie prefers a measure to %s with saved or automatic labels', (key) => {
  const data = result([key, 'name', 'count'], [[810, 'East', 3], [920, 'West', 9]]);
  for (const x of ['name', null]) {
    expect(resolveAxes(data, 'pie', { ...blank, x })).toEqual({ x: 'name', y: ['count'], autoX: x === null, autoY: true });
  }
  expect(picked(data, 'pie', { ...blank, y: [key] })).toEqual({ x: 'name', y: [key] });
  expect(picked(data, 'bar').y).toEqual([key, 'count']);
});

test('a pie keeps the first available measure and falls back to the identifier only without one', () => {
  const data = result(['id', 'group_id', 'name', 'amount', 'count'], [[14, 80, 'East', '0.00', 3]]);
  expect(picked(data, 'pie')).toEqual({ x: 'name', y: ['amount'] });
  expect(picked(result(['id', 'name'], [[14, 'East']]), 'pie')).toEqual({ x: 'name', y: ['id'] });
  expect(picked(result(['id', 'name', 'count'], [[14, 'East', 'none']]), 'pie').y).toEqual(['id']);
});
