import { expect, it } from 'vitest';

import type { QueryResult, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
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

it('says the unit of amounts no riyal symbol is drawn beside: upright columns and several series', () => {
  const columns: VisualConfig = { x: 'month', y: ['revenue'], money: ['revenue'] };
  const result = months(['2026-11', 1], ['2026-12', 2]);
  expect(headerPeriod('bar', columns, result)).toBe(`2026، ${t('chart.in_riyals')}`);
  expect(headerPeriod('bar', columns, months(['2025-12', 1], ['2026-01', 2]))).toBe(t('chart.in_riyals'));
  const two: QueryResult = { columns: ['month', 'revenue', 'refunds'], rows: [['2026-11', 3, 1], ['2026-12', 4, 2]], truncated: false };
  expect(headerPeriod('line', { x: 'month', y: ['revenue', 'refunds'], money: ['revenue', 'refunds'] }, two)).toBe(`2026، ${t('chart.in_riyals')}`);
});

it('says no unit where the figures carry the symbol, as one line and a bar list do, or where they are not amounts', () => {
  const visual: VisualConfig = { x: 'month', y: ['revenue'], money: ['revenue'] };
  const result = months(['2026-11', 1], ['2026-12', 2]);
  expect(headerPeriod('line', visual, result)).toBe('2026');
  expect(headerPeriod('area', visual, result)).toBe('2026');
  expect(headerPeriod('bar', { ...visual, money: [] }, result)).toBe('2026');
  const cities: QueryResult = { columns: ['month', 'revenue'], rows: [['Riyadh', 5]], truncated: false };
  expect(headerPeriod('bar', visual, cities)).toBeNull();
});

it('names the year a coloured table leaves out of its dates, on whichever side they are', () => {
  const result: QueryResult = { columns: ['city', 'month', 'sales'], rows: [['Riyadh', '2026-01-01', 5], ['Riyadh', '2026-02-01', 6], ['Jeddah', '2026-01-01', 7]], truncated: false };
  const visual: VisualConfig = { x: 'city', col_col: 'month', y: ['sales'], money: [] };
  expect(headerPeriod('pivot', visual, result)).toBe('2026');
  expect(headerPeriod('pivot', { ...visual, x: 'month', col_col: 'city' }, result)).toBe('2026');
  // One month alone is written with its year.
  const one: QueryResult = { ...result, rows: [['Riyadh', '2026-01', 5], ['Jeddah', '2026-01', 7]] };
  expect(headerPeriod('pivot', visual, one)).toBeNull();
  expect(headerPeriod('pivot', { ...visual, col_col: 'gone' }, result)).toBeNull();
});

it('says the unit of a coloured table of amounts, whose names of cities would read as amounts beside a symbol', () => {
  const result: QueryResult = { columns: ['city', 'channel', 'sales'], rows: [['Riyadh', 'app', 5], ['Jeddah', 'app', 7]], truncated: false };
  const visual: VisualConfig = { x: 'city', col_col: 'channel', y: ['sales'], money: ['sales'] };
  expect(headerPeriod('pivot', visual, result)).toBe(t('chart.in_riyals'));
  expect(headerPeriod('pivot', { ...visual, money: [] }, result)).toBeNull();
});
