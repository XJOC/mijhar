import { expect, test } from 'vitest';

import type { Cell, QueryResult } from '../../../api/types';
import { t } from '../../../i18n';
import { drawnAs, seriesLabel, toChartData, type PlotType } from './chartData';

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
  expect(toChartData(sales, { x: 'month', y: ['orders'], money: [] }, 'bar')).toEqual({
    ok: true,
    data: { labels: ['2024-01', '2024-02'], shown: ['يناير', 'فبراير'], series: [{ name: 'orders', values: [10, 12], money: false, decimals: null }], other: false },
  });
});

test('several series in the order of y, numbers sent as text converted', () => {
  expect(toChartData(sales, { x: 'month', y: ['revenue', 'orders'], money: [] }, 'line')).toEqual({
    ok: true,
    data: {
      labels: ['2024-01', '2024-02'],
      shown: ['يناير', 'فبراير'],
      series: [
        { name: 'revenue', values: [1500.5, 1800], money: false, decimals: 2 },
        { name: 'orders', values: [10, 12], money: false, decimals: null },
      ],
      other: false,
    },
  });
});

test('a series goes by the name a person gave its column, and by the column where nobody did', () => {
  const drawn = toChartData(sales, { x: 'month', y: ['orders', 'revenue'], money: [], table_columns: [{ name: 'revenue', label: 'المبيعات', hidden: false }] }, 'line');
  expect(drawn.ok && drawn.data.series.map(seriesLabel)).toEqual(['orders', 'المبيعات']);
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
  expect(toChartData(withNulls, { x: 'day', y: ['n'], money: [] }, 'area')).toEqual({
    ok: true,
    data: {
      labels: [t('value.null'), '2024-01-02', '2024-01-03'],
      shown: [t('value.null'), '2 يناير', '3 يناير'],
      series: [{ name: 'n', values: [3, null, null], money: false, decimals: null }],
      other: false,
    },
  });
});

test('number labels on the x axis are written without grouping', () => {
  const years = result(['year', 'n'], [[2024, 1]]);
  expect(toChartData(years, { x: 'year', y: ['n'], money: [] }, 'bar')).toMatchObject({
    ok: true,
    data: { labels: ['2024'] },
  });
});

test('a missing x or y column is reported by name', () => {
  expect(toChartData(sales, { x: 'week', y: ['orders'], money: [] }, 'bar')).toEqual({
    ok: false,
    problem: { kind: 'missing_column', column: 'week' },
  });
  expect(toChartData(sales, { x: 'month', y: ['orders', 'profit'], money: [] }, 'line')).toEqual({
    ok: false,
    problem: { kind: 'missing_column', column: 'profit' },
  });
});

test('an x or y left empty is picked from the result, and a saved one stays', () => {
  const saved = toChartData(sales, { x: 'month', y: ['orders', 'revenue'], money: [] }, 'bar');
  expect(saved.ok).toBe(true);
  expect(toChartData(sales, { x: null, y: [], money: [] }, 'bar')).toEqual(saved);
  expect(toChartData(sales, { x: null, y: ['orders', 'revenue'], money: [] }, 'bar')).toEqual(saved);
  expect(toChartData(sales, { x: 'month', y: [], money: [] }, 'bar')).toEqual(saved);
  expect(toChartData(sales, { x: 'month', y: ['revenue'], money: [] }, 'bar')).toMatchObject({ ok: true, data: { series: [{ name: 'revenue' }] } });
});

test('a pie picks one value column, and the money list still marks the columns it names', () => {
  expect(toChartData(sales, { x: null, y: [], money: ['orders'] }, 'pie')).toMatchObject({
    ok: true,
    data: { series: [{ name: 'orders', money: true }] },
  });
});

test('no axis is reported when the result has no column to pick', () => {
  const noAxis = { ok: false, problem: { kind: 'no_axis' } };
  expect(toChartData(result(['a', 'b'], [['p', 'q']]), { x: null, y: [], money: [] }, 'bar')).toEqual(noAxis);
  expect(toChartData(result(['n'], [[1]]), { x: null, y: [], money: [] }, 'line')).toEqual(noAxis);
  expect(toChartData(result(['city', 'orders'], []), { x: null, y: [], money: [] }, 'bar')).toEqual(noAxis);
});

test('an empty result is empty once the configuration is valid', () => {
  const empty = result(['month', 'orders'], []);
  expect(toChartData(empty, { x: 'month', y: ['orders'], money: [] }, 'bar')).toEqual({
    ok: false,
    problem: { kind: 'empty' },
  });
  expect(toChartData(empty, { x: 'month', y: ['revenue'], money: [] }, 'bar')).toEqual({
    ok: false,
    problem: { kind: 'missing_column', column: 'revenue' },
  });
});

test('pie takes one value column', () => {
  expect(toChartData(sales, { x: 'month', y: ['orders'], money: [] }, 'pie')).toEqual({
    ok: true,
    data: { labels: ['2024-01', '2024-02'], shown: ['يناير', 'فبراير'], series: [{ name: 'orders', values: [10, 12], money: false, decimals: null }], other: false },
  });
  expect(toChartData(sales, { x: 'month', y: ['orders', 'revenue'], money: [] }, 'pie')).toEqual({
    ok: false,
    problem: { kind: 'pie_multiple_values' },
  });
});

test('DECIMAL values sent as text draw the same values as numbers', () => {
  const visual = { x: 'item', y: ['price'], money: [] };
  const asText = result(['item', 'price'], [['a', '47.10'], ['b', '0.00'], ['c', '-0.50'], ['d', '1234567.89']]);
  const asNumbers = result(['item', 'price'], [['a', 47.1], ['b', 0], ['c', -0.5], ['d', 1234567.89]]);
  const values = (data: ReturnType<typeof toChartData>) => (data.ok ? data.data.series.map((series) => series.values) : null);
  expect(values(toChartData(asText, visual, 'bar'))).toEqual(values(toChartData(asNumbers, visual, 'bar')));
  expect(toChartData(asText, visual, 'line')).toEqual({
    ok: true,
    data: { labels: ['a', 'b', 'c', 'd'], shown: ['a', 'b', 'c', 'd'], series: [{ name: 'price', values: [47.1, 0, -0.5, 1234567.89], money: false, decimals: 2 }], other: false },
  });
});

test('a value column listed in money is a series of amounts', () => {
  const built = toChartData(sales, { x: 'month', y: ['orders', 'revenue'], money: ['revenue'] }, 'line');
  expect(built.ok && built.data.series.map((series) => series.money)).toEqual([false, true]);
});

test('a sixth value series and beyond fold into one "other" series with their sum', () => {
  const wide = result(
    ['day', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 'previous_value'],
    [
      ['d1', 1, 2, 3, 4, 5, 6, 7, 9],
      ['d2', 1, 2, 3, 4, 5, null, null, 9],
    ],
  );
  const y = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 'previous_value'];
  const built = toChartData(wide, { x: 'day', y, money: ['s6', 's7'] }, 'line');
  expect(built.ok).toBe(true);
  if (built.ok) {
    expect(built.data.other).toBe(true);
    expect(built.data.series.map((series) => series.name)).toEqual(['s1', 's2', 's3', 's4', 's5', 'previous_value', t('chart.other')]);
    expect(built.data.series.at(-1)).toEqual({ name: t('chart.other'), values: [13, null], money: true, decimals: null });
  }
});

test('five series stay as they are', () => {
  const five = result(['day', 'a', 'b', 'c', 'd', 'e'], [['d1', 1, 2, 3, 4, 5]]);
  const built = toChartData(five, { x: 'day', y: ['a', 'b', 'c', 'd', 'e'], money: [] }, 'bar');
  expect(built.ok && built.data).toMatchObject({ other: false });
  expect(built.ok && built.data.series).toHaveLength(5);
});

test('a pie shows all seven names past the five palette slots', () => {
  const cities = result(
    ['city', 'n'],
    ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((city, index) => [city, index + 1]),
  );
  const built = toChartData(cities, { x: 'city', y: ['n'], money: [] }, 'pie');
  expect(built.ok && built.data).toEqual({
    labels: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    shown: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    series: [{ name: 'n', values: [1, 2, 3, 4, 5, 6, 7], money: false, decimals: null }],
    other: false,
  });
});

function pie(numbers: (number | null)[]) {
  const cities = result(['city', 'n'], numbers.map((number, i) => [`city${String(i)}`, number]));
  const built = toChartData(cities, { x: 'city', y: ['n'], money: [] }, 'pie');
  if (!built.ok) throw new Error(built.problem.kind);
  return built.data;
}

test('a pie folds only small slices beyond twelve and retains the row of each selectable slice', () => {
  const first = Array.from({ length: 12 }, (_, index) => index);
  const data = pie([...first.map(() => 1), 2, 10, 3, 973]);
  expect(data.sliceRows).toEqual([...first, 13, 15]);
  expect(data.labels.slice(-3)).toEqual(['city13', 'city15', t('chart.other')]);
  expect(data.shown).toEqual(data.labels);
  expect(data.series[0]?.values).toEqual([...first.map(() => 1), 10, 973, 5]);
  expect(data.other).toBe(true);
});

test('a single small slice keeps its name, and zero totals and NULL tails stay bounded', () => {
  const first = Array.from({ length: 12 }, () => 100);
  expect(pie([...first, 1]).labels.at(-1)).toBe('city12');
  expect(pie([...first, null, null]).series[0]?.values.at(-1)).toBeNull();
  const zeros = pie(Array.from({ length: 5000 }, () => 0));
  expect(zeros.labels).toHaveLength(13);
  expect(zeros.series[0]?.values.at(-1)).toBe(0);
});

test('a pie refuses a refund even when it would be hidden in a positive other slice', () => {
  const sales: QueryResult = {
    columns: ['city', 'n'],
    rows: [['a', 100], ['b', 3], ['c', null], ['d', 0], ['e', 4], ...Array.from({ length: 7 }, () => ['h', 1000]), ['f', 50], ['g', '-20.00']],
    truncated: false,
  };
  const visual = { x: 'city', y: ['n'], money: [] };
  for (const rows of [[['a', 100], ['b', -20]], sales.rows]) {
    expect(toChartData({ ...sales, rows }, visual, 'pie')).toEqual({ ok: false, problem: { kind: 'pie_negative' } });
  }
  expect(toChartData(sales, visual, 'bar').ok).toBe(true);
});

test('one period is drawn as a column, with one series or several, and two make a line', () => {
  const months = (count: number, type: PlotType) => {
    const rows = ['2026-11-01', '2026-12-01'].slice(-count).map((month, index) => [month, 5 + index, 9]);
    const checked = toChartData({ columns: ['month', 'orders', 'returns'], rows, truncated: false }, { x: 'month', y: ['orders', 'returns'], money: [] }, type);
    if (!checked.ok) throw new Error('Expected data');
    return drawnAs(type, checked.data);
  };
  expect((['line', 'area', 'bar'] as const).map((type) => months(1, type))).toEqual(['bar', 'bar', 'bar']);
  expect((['line', 'area', 'bar'] as const).map((type) => months(2, type))).toEqual(['line', 'area', 'bar']);
});
