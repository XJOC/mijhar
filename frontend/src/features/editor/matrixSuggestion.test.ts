import { expect, test } from 'vitest';

import type { Cell, QueryResult } from '../../api/types';
import { emptyDef, withTable } from '../builder/defOps';
import type { VisualSuggestion } from '../builder/suggestVisual';
import { forAnswer, pivotTotals, sharesScale } from './matrixSuggestion';

const crossed: VisualSuggestion = { type: 'pivot', reason: 'two_breakdowns', x: 'city', col_col: 'channel', y: ['sales'], money: ['sales'] };
const asRows = { type: 'table', reason: 'two_breakdowns', x: null, y: [], money: ['sales'] };

function answer(cities: number, channels: number, more: Cell[][] = []): QueryResult {
  const rows = Array.from({ length: Math.max(cities, channels) }, (_, i) => [`c${String(i % cities)}`, `h${String(i % channels)}`, i]);
  return { columns: ['city', 'channel', 'sales'], rows: [...rows, ...more], truncated: false };
}

test('two names are crossed when the answer has few enough of them', () => {
  expect(forAnswer(crossed, answer(60, 12), 'table')).toEqual(crossed);
  expect(forAnswer(crossed, answer(61, 4), 'pivot')).toEqual(asRows);
  expect(forAnswer(crossed, answer(13, 14), 'pivot')).toEqual(asRows);
});

test('the shorter list goes across the top whichever name came first', () => {
  expect(forAnswer(crossed, answer(4, 40), 'table')).toEqual({ ...crossed, x: 'channel', col_col: 'city' });
});

test('an answer that cannot be crossed stays rows', () => {
  expect(forAnswer(crossed, answer(3, 3, [[null, 'h1', 5]]), 'pivot')).toEqual(asRows);
  expect(forAnswer(crossed, { ...answer(3, 3), truncated: true }, 'pivot')).toEqual(asRows);
  // The lowest of a text column is no figure.
  expect(forAnswer(crossed, answer(3, 3, [['c1', 'h2', 'abc']]), 'pivot')).toEqual(asRows);
});

test('before its answer is in, a question keeps the drawing it has', () => {
  expect(forAnswer(crossed, null, 'table')).toEqual(asRows);
  expect(forAnswer(crossed, null, 'pivot')).toEqual(crossed);
  expect(forAnswer(crossed, null, 'bar')).toEqual(crossed);
  const line: VisualSuggestion = { type: 'line', reason: 'date_breakdown', x: 'day', y: ['sales'], money: [] };
  expect(forAnswer(line, null, 'table')).toBe(line);
});

test('values share an axis while the largest of each is within ten times of the others, and never before their answer', () => {
  const result: QueryResult = { columns: ['day', 'sales', 'refunds', 'average'], rows: [['a', 900, '-400', 9], ['b', '1000', 120, 99]], truncated: false };
  expect(sharesScale(result, ['sales', 'refunds'])).toBe(true);
  expect(sharesScale(result, ['sales', 'average'])).toBe(false);
  expect(sharesScale({ ...result, rows: [['a', 1000, 100, 0]] }, ['sales', 'refunds'])).toBe(true);
  // Nothing but zeros is no height to share.
  expect(sharesScale({ ...result, rows: [['a', 1000, 100, 0]] }, ['sales', 'average'])).toBe(false);
  expect(sharesScale(result, ['sales', 'gone'])).toBe(false);
  expect(sharesScale(null, ['sales'])).toBe(false);
});

test('only sums and counts are totalled', () => {
  const def = withTable(emptyDef(), 'orders');
  const column = { table: 'orders', name: 'total' };
  expect(pivotTotals({ ...def, measures: [{ fn: 'count', as: 'v' }] }, 'v')).toEqual({});
  expect(pivotTotals({ ...def, measures: [{ fn: 'sum', column, as: 'v' }] }, 'v')).toEqual({});
  for (const fn of ['avg', 'distinct', 'min', 'max', 'stddev'] as const) {
    expect(pivotTotals({ ...def, measures: [{ fn, column, as: 'v' }] }, 'v')).toEqual({ totals: { rows: false, cols: false } });
  }
  expect(pivotTotals(null, 'v')).toEqual({});
});
