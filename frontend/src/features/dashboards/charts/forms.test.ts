import { expect, test } from 'vitest';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { answerForms } from './forms';

const visual: VisualConfig = { x: null, y: [], money: [] };
const months = (count: number, series = 1): QueryResult => ({
  columns: ['month', ...Array.from({ length: series }, (_, at) => `value_${String(at)}`)],
  rows: Array.from({ length: count }, (_, at) => [`${String(2000 + Math.floor(at / 12))}-${String((at % 12) + 1).padStart(2, '0')}-01`, ...Array.from({ length: series }, () => at + 1)]),
  truncated: false,
});
const cities: QueryResult = { columns: ['city', 'total'], rows: [['Jeddah', 5], ['Riyadh', 9]], truncated: false };

test('a sequence over time reads as columns and as a line, its own drawing first', () => {
  expect(answerForms('bar', visual, months(12))).toEqual(['bar', 'area', 'table']);
  expect(answerForms('line', visual, months(12))).toEqual(['line', 'bar', 'table']);
  expect(answerForms('area', visual, months(12))).toEqual(['area', 'bar', 'table']);
});

test('several series take a line, which hides none of them', () => {
  expect(answerForms('bar', visual, months(12, 2))).toEqual(['bar', 'line', 'table']);
});

test('names, one point and long sequences keep their own drawing', () => {
  expect(answerForms('bar', visual, cities)).toEqual(['bar', 'table']);
  expect(answerForms('line', visual, months(1))).toEqual(['line', 'table']);
  expect(answerForms('line', visual, months(90))).toEqual(['line', 'table']);
});

test('every other drawing has its table alone, as does one still loading', () => {
  expect(answerForms('pie', visual, cities)).toEqual(['pie', 'table']);
  expect(answerForms('kpi', { ...visual, kpi_mode: 'series' }, months(12))).toEqual(['kpi', 'table']);
  expect(answerForms('bar', visual, undefined)).toEqual(['bar', 'table']);
});

test('a comparison of periods and a pivot in levels keep their own drawing: a table there would show rows that are not the answer', () => {
  const period = { from: 'from', to: 'to', time_zone: 'UTC' as const, comparison: 'previous' as const, coverage_start: '2026-01-01', coverage_end: '2026-12-31' };
  const compared: QueryResult = {
    ...months(12),
    period: { comparison: 'previous', timeZone: 'UTC', start: '2026-01-01', endExclusive: '2026-02-01', coverage: { start: '2026-01-01', endExclusive: '2027-01-01' }, executedAt: '2026-02-01T00:00Z' },
  };
  expect(answerForms('kpi', { ...visual, kpi_mode: 'series', period }, months(12))).toEqual([]);
  expect(answerForms('kpi', { ...visual, kpi_mode: 'series' }, compared)).toEqual([]);
  expect(answerForms('pivot', { ...visual, pivot_levels: { children: ['town'], measures: [{ as: 'total', fn: 'sum' }] } }, cities)).toEqual([]);
});
