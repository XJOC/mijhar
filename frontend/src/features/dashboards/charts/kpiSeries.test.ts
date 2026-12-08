import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { formatCell } from './format';
import { changeTone } from './kpi';
import { computeKpiSeries, type KpiSeries } from './kpiSeries';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const visual: VisualConfig = { x: 'month', y: ['revenue'], money: [], kpi_mode: 'series' };
const months = result(
  ['month', 'revenue'],
  [
    ['2026-10', 1208100],
    ['2026-11', 1142700],
    ['2026-12', 1284500],
  ],
);

function series(from: QueryResult, config: VisualConfig = visual): KpiSeries {
  const computed = computeKpiSeries(from, config);
  if (!computed.ok) {
    throw new Error(`expected a series, got ${computed.problem.kind}`);
  }
  return computed.series;
}

test('a date column and a value column compare the last row with the one before', () => {
  const one = series(months);
  expect(one.last.label).toBe('2026-12');
  expect(one.previous?.label).toBe('2026-11');
  expect(one.last.shown).toBe('ديسمبر 2026');
  expect(one.previous?.shown).toBe('نوفمبر 2026');
  expect(one.change).toBeCloseTo((1284500 - 1142700) / 1142700);
  expect(one.points).toHaveLength(3);
});

test('rows are sorted by the date ascending in the browser, whatever order the query returned', () => {
  const unsorted = result(
    ['month', 'revenue'],
    [
      ['2026-12', 1284500],
      ['2026-10', 1208100],
      ['2026-11', 1142700],
    ],
  );
  expect(series(unsorted).points.map((point) => point.label)).toEqual(['2026-10', '2026-11', '2026-12']);
  expect(series(unsorted).last.value).toBe(1284500);
});

test('a series of one row shows the figure with no change and no problem', () => {
  const one = series(result(['month', 'revenue'], [['2026-12', 1284500]]));
  expect(one.previous).toBeNull();
  expect(one.change).toBeNull();
  expect(one.last.value).toBe(1284500);
});

test('a NULL last value has no change; a NULL before it has none either', () => {
  expect(series(result(['month', 'revenue'], [['2026-11', 100], ['2026-12', null]])).change).toBeNull();
  expect(series(result(['month', 'revenue'], [['2026-11', null], ['2026-12', 100]])).change).toBeNull();
});

test('DECIMAL text keeps its digits in the figure and in the compared value', () => {
  const decimals = series(result(['month', 'revenue'], [['2026-11', '1142700.50'], ['2026-12', '1284500.00']]));
  expect(formatCell(decimals.last.cell)).toBe('1,284,500.00');
  expect(formatCell(decimals.previous?.cell ?? null)).toBe('1,142,700.50');
  expect(decimals.decimals).toBe(2);
  expect(decimals.change).toBeCloseTo((1284500 - 1142700.5) / 1142700.5);
});

test('the value column listed in money makes the figure an amount', () => {
  expect(series(months, { ...visual, money: ['revenue'] }).money).toBe(true);
  expect(series(months).money).toBe(false);
});

test('days and date-times are dates too', () => {
  const days = series(result(['day', 'orders'], [['2026-12-01', 4], ['2026-12-02T09:30:00', 6]]), { ...visual, x: 'day', y: ['orders'] });
  expect(days.last.value).toBe(6);
});

test('a date or value column left empty is picked from the result', () => {
  const saved = computeKpiSeries(months, visual);
  expect(saved.ok).toBe(true);
  expect(computeKpiSeries(months, { ...visual, x: null })).toEqual(saved);
  expect(computeKpiSeries(months, { ...visual, y: [] })).toEqual(saved);
  expect(computeKpiSeries(months, { ...visual, x: null, y: [] })).toEqual(saved);
});

test('a result with no column to pick, or a value column count other than one, asks for a date column and one value column', () => {
  const problem = { ok: false, problem: { kind: 'kpi_series_columns' } };
  expect(computeKpiSeries(result(['month'], [['2026-12']]), { ...visual, x: null, y: [] })).toEqual(problem);
  expect(computeKpiSeries(months, { ...visual, y: ['revenue', 'revenue'] })).toEqual(problem);
});

test('an x column that is not dates asks for a date column', () => {
  const names = result(['city', 'revenue'], [['الرياض', 10], ['جدة', 20]]);
  expect(computeKpiSeries(names, { ...visual, x: 'city' })).toEqual({ ok: false, problem: { kind: 'kpi_series_columns' } });
});

test('a column the result does not have is named, and an empty result is empty', () => {
  expect(computeKpiSeries(months, { ...visual, y: ['gone'] })).toEqual({ ok: false, problem: { kind: 'missing_column', column: 'gone' } });
  expect(computeKpiSeries(result(['month', 'revenue'], []), visual)).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('better decides the tone of the change: a rise is good going up, a fall is good going down', () => {
  expect(changeTone(0.1, 'up')).toBe('good');
  expect(changeTone(-0.1, 'up')).toBe('bad');
  expect(changeTone(-0.1, 'down')).toBe('good');
  expect(changeTone(0.1, 'down')).toBe('bad');
  expect(changeTone(0, 'up')).toBe('flat');
  expect(changeTone(0, 'down')).toBe('flat');
});
