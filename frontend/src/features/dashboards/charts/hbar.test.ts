import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { computeHBar, type HBar } from './hbar';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const cities = result(
  ['city', 'orders', 'previous_orders'],
  [
    ['الرياض', 3120, 2870],
    ['جدة', 2240, 2310],
    ['تبوك', 210, 198],
  ],
);

function bars(from: QueryResult, config: VisualConfig): HBar {
  const computed = computeHBar(from, config);
  if (!computed.ok) {
    throw new Error(`expected bars, got ${computed.problem.kind}`);
  }
  return computed.hbar;
}

test('one series: rows as returned, the largest value, and the total over every row', () => {
  const one = bars(cities, { x: 'city', y: ['orders'], money: [] });
  expect(one.data.labels).toEqual(['الرياض', 'جدة', 'تبوك']);
  expect(one.data.series).toHaveLength(1);
  expect(one.largest).toBe(3120);
  expect(one.total).toBe(3120 + 2240 + 210);
});

test('two series: a previous_ column is the comparison and takes prev, the rest take the accent or the palette', () => {
  const two = bars(cities, { x: 'city', y: ['orders', 'previous_orders'], money: [] });
  expect(two.data.series.map((series) => series.name)).toEqual(['orders', 'previous_orders']);
  expect(two.comparison).toEqual([false, true]);
  expect(two.largest).toBe(3120);
  // The footer's total is the first series'.
  expect(two.total).toBe(3120 + 2240 + 210);
});

test('up to five series are kept as they are', () => {
  const wide = result(['k', 'a', 'b', 'c', 'd', 'e'], [['x', 1, 2, 3, 4, 5]]);
  expect(bars(wide, { x: 'k', y: ['a', 'b', 'c', 'd', 'e'], money: [] }).data.series).toHaveLength(5);
});

test('NULL cells are gaps in the values and add nothing to the total', () => {
  const gap = result(['city', 'orders'], [['a', 10], ['b', null], ['c', 5]]);
  const one = bars(gap, { x: 'city', y: ['orders'], money: [] });
  expect(one.data.series[0]?.values).toEqual([10, null, 5]);
  expect(one.total).toBe(15);
});

test('DECIMAL text keeps its scale for the values', () => {
  const money = result(['city', 'revenue'], [['a', '1500.50'], ['b', '800.00']]);
  const one = bars(money, { x: 'city', y: ['revenue'], money: ['revenue'] });
  expect(one.data.series[0]?.decimals).toBe(2);
  expect(one.data.series[0]?.money).toBe(true);
});

test('a label or value column left empty is picked from the result, up to five value columns', () => {
  const saved = computeHBar(cities, { x: 'city', y: ['orders', 'previous_orders'], money: [] });
  expect(saved.ok).toBe(true);
  expect(computeHBar(cities, { x: null, y: [], money: [] })).toEqual(saved);
  expect(computeHBar(cities, { x: 'city', y: [], money: [] })).toEqual(saved);
  expect(computeHBar(cities, { x: null, y: ['orders', 'previous_orders'], money: [] })).toEqual(saved);
});

test('no label column or value column asks for them when the result has none to pick; a missing column is named; an empty result is empty', () => {
  expect(computeHBar(result(['a', 'b'], [['p', 'q']]), { x: null, y: [], money: [] })).toEqual({ ok: false, problem: { kind: 'no_axis' } });
  expect(computeHBar(cities, { x: 'city', y: ['gone'], money: [] })).toEqual({ ok: false, problem: { kind: 'missing_column', column: 'gone' } });
  expect(computeHBar(result(['city', 'orders'], []), { x: 'city', y: ['orders'], money: [] })).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('a subtotal beyond safe integers does not make the result depend on row order', () => {
  const max = Number.MAX_SAFE_INTEGER;
  for (const values of [[max, 2, -max], [max, -max, 2], [2, max, -max], [2, -max, max], [-max, 2, max], [-max, max, 2]]) {
    const from = result(['city', 'n'], values.map((value, index) => [String(index), value]));
    expect(bars(from, { x: 'city', y: ['n'], money: [] }).total).toBe(2);
  }
});

test('the total uses the source text before the chart rounds it to a number', () => {
  const visual = { x: 'city', y: ['n'], money: [] };
  const large = result(['city', 'n'], [['a', '9007199254740992'], ['b', 1]]);
  expect(bars(large, visual).total).toBe('9007199254740993');
  const cents = result(['city', 'n'], [['a', '9007199254740993.20'], ['b', '-9007199254740992.10']]);
  expect(bars(cents, visual).total).toBe('1.10');
});
