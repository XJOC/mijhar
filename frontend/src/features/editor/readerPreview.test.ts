import { expect, test } from 'vitest';

import type { Cell, ChartType, QueryResult, VisualConfig } from '../../api/types';
import { readerPreview } from './readerPreview';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const gauge: VisualConfig = { x: null, y: ['score'], money: [], range: { min: '0', max: '100', cuts: ['60', '80'] } };
const scores = result(['score'], [[84]]);

test('a card that gives readers a sentence shows it, written from the result', () => {
  expect(readerPreview('gauge', 'رضا العملاء', scores, gauge)).toEqual({
    kind: 'sentence',
    text: 'رضا العملاء: 84 على مدى من 0 إلى 100، في نطاق جيد (80 إلى 100).',
  });
});

test('every new type has a sentence', () => {
  const days = result(['day', 'a', 'b'], [['2026-12-01', 5, 2], ['2026-12-02', 6, 3]]);
  const cases: [ChartType, QueryResult, VisualConfig][] = [
    ['kpi', result(['m', 'v'], [['2026-11', 1], ['2026-12', 2]]), { x: 'm', y: ['v'], money: [], kpi_mode: 'series' }],
    ['progress', result(['s'], [[1]]), { x: null, y: ['s'], money: [], goal: { value: '10' } }],
    ['gauge', scores, gauge],
    ['hbar', days, { x: 'day', y: ['a'], money: [] }],
    ['combo', days, { x: 'day', y: ['a', 'b'], money: [], lines: ['b'] }],
    ['funnel', days, { x: 'day', y: ['a'], money: [] }],
  ];
  for (const [type, from, visual] of cases) {
    expect(readerPreview(type, 'x', from, visual).kind).toBe('sentence');
  }
});

test('before a run, or when the settings do not fit the result, there is no sentence yet', () => {
  expect(readerPreview('gauge', 'x', null, gauge)).toEqual({ kind: 'unavailable' });
  expect(readerPreview('gauge', 'x', result(['other'], [[1]]), gauge)).toEqual({ kind: 'unavailable' });
  expect(readerPreview('progress', 'x', scores, { x: null, y: ['score'], money: [] })).toEqual({ kind: 'unavailable' });
});

test('a KPI of one value and the older types give readers their title only, so the group is not shown', () => {
  for (const type of ['kpi', 'line', 'area', 'bar', 'pie', 'table'] as const) {
    expect(readerPreview(type, 'x', scores, { x: null, y: [], money: [] })).toEqual({ kind: 'none' });
  }
});
