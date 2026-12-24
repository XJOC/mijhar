import { expect, it } from 'vitest';

import type { QueryResult, VisualConfig } from '../../api/types';
import { headerPeriod } from './headerPeriod';

const SERIES: VisualConfig = { x: 'month', y: ['revenue'], money: [], kpi_mode: 'series' };

function months(...rows: [string, number][]): QueryResult {
  return { columns: ['month', 'revenue'], rows, truncated: false };
}

it('names the period of the last point, as the chart axes write a month', () => {
  const result = months(['2026-11', 1_142_700], ['2026-12', 1_284_500]);
  expect(headerPeriod('kpi', SERIES, result)).toBe('ديسمبر 2026');
});

it('takes the last point by date, whatever order the query returned', () => {
  const result = months(['2026-12', 1_284_500], ['2026-11', 1_142_700]);
  expect(headerPeriod('kpi', SERIES, result)).toBe('ديسمبر 2026');
});

it('names the day for a daily series', () => {
  const result: QueryResult = { columns: ['month', 'revenue'], rows: [['2026-12-05', 10], ['2026-12-06', 12]], truncated: false };
  expect(headerPeriod('kpi', SERIES, result)).toBe('6 ديسمبر 2026');
});

it('shows the period of a series of one point too', () => {
  expect(headerPeriod('kpi', SERIES, months(['2026-12', 5]))).toBe('ديسمبر 2026');
});

it('has none before the result arrives, for a single-value KPI, for other types, or for a result that is not a series', () => {
  const result = months(['2026-12', 5]);
  expect(headerPeriod('kpi', SERIES, undefined)).toBeNull();
  expect(headerPeriod('kpi', { ...SERIES, kpi_mode: 'single' }, result)).toBeNull();
  expect(headerPeriod('kpi', { x: null, y: ['revenue'], money: [] }, result)).toBeNull();
  expect(headerPeriod('gauge', SERIES, result)).toBeNull();
  const notDates: QueryResult = { columns: ['month', 'revenue'], rows: [['Riyadh', 5]], truncated: false };
  expect(headerPeriod('kpi', SERIES, notDates)).toBeNull();
});

it('adds the year a chart over months of one year leaves out of its labels, and nothing across two years', () => {
  const visual: VisualConfig = { x: 'month', y: ['revenue'], money: [] };
  expect(headerPeriod('bar', visual, months(['2026-11', 1], ['2026-12', 2]))).toBe('2026');
  expect(headerPeriod('bar', visual, months(['2025-12', 1], ['2026-01', 2]))).toBeNull();
});
