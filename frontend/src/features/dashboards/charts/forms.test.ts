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

test('a sequence over time reads as columns and as a line', () => {
  expect(answerForms('bar', visual, months(12))).toEqual(['bar', 'area', 'table']);
  expect(answerForms('line', visual, months(12))).toEqual(['bar', 'line', 'table']);
  expect(answerForms('area', visual, months(12))).toEqual(['bar', 'area', 'table']);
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
