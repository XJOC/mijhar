import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { autoSecondAxis, axisBounds, computeCombo, niceStep, secondAxisReason, type Combo } from './combo';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const days = result(
  ['day', 'revenue', 'rate'],
  [
    ['2026-12-01', 37900, 2.5],
    ['2026-12-02', 40100, 2.9],
    ['2026-12-03', 41300, 3.1],
  ],
);
const visual: VisualConfig = { x: 'day', y: ['revenue', 'rate'], money: [], lines: ['rate'] };

function combo(from: QueryResult, config: VisualConfig = visual): Combo {
  const computed = computeCombo(from, config);
  if (!computed.ok) {
    throw new Error(`expected a combo, got ${computed.problem.kind}`);
  }
  return computed.combo;
}

test('lines are the columns of `lines`; the rest of y are bars, in the order of y', () => {
  const one = combo(days);
  expect(one.data.series.map((series) => series.name)).toEqual(['revenue', 'rate']);
  expect(one.kinds).toEqual(['bar', 'line']);
});

test('a column in the middle of y can be the line', () => {
  const three = result(['day', 'a', 'b', 'c'], [['2026-12-01', 1, 2, 3]]);
  expect(combo(three, { x: 'day', y: ['a', 'b', 'c'], money: [], lines: ['b'] }).kinds).toEqual(['bar', 'line', 'bar']);
});

test('the second axis follows second_axis when it is set, in either direction', () => {
  expect(combo(days, { ...visual, second_axis: false }).secondAxis).toBe(false);
  const close = result(['day', 'a', 'b'], [['2026-12-01', 10, 12]]);
  expect(combo(close, { x: 'day', y: ['a', 'b'], money: [], lines: ['b'], second_axis: true }).secondAxis).toBe(true);
});

test('with no second_axis it is automatic: on when the largest values differ by more than 10 times', () => {
  expect(combo(days).secondAxis).toBe(true);
  const close = result(['day', 'a', 'b'], [['2026-12-01', 10, 12]]);
  expect(combo(close, { x: 'day', y: ['a', 'b'], money: [], lines: ['b'] }).secondAxis).toBe(false);
});

test('automatic second axis: exactly 10 times is not more, and either side may be the larger', () => {
  const kinds = ['bar', 'line'] as const;
  const series = (bar: number, line: number) => ({
    labels: ['a'],
    shown: ['a'],
    other: false,
    series: [
      { name: 'b', values: [bar], money: false, decimals: null },
      { name: 'l', values: [line], money: false, decimals: null },
    ],
  });
  expect(autoSecondAxis(series(1000, 100), kinds)).toBe(false);
  expect(autoSecondAxis(series(1001, 100), kinds)).toBe(true);
  expect(autoSecondAxis(series(5, 500), kinds)).toBe(true);
  expect(autoSecondAxis(series(5, 0), kinds)).toBe(false);
});

test('NULL cells stay gaps in the values', () => {
  const gap = result(['day', 'revenue', 'rate'], [['2026-12-01', 5, null], ['2026-12-02', null, 2]]);
  expect(combo(gap).data.series.map((series) => series.values)).toEqual([[5, null], [null, 2]]);
});

test('without a line, with every column a line, or with one column, the combo needs bars and a line', () => {
  const problem = { ok: false, problem: { kind: 'combo_kinds' } };
  expect(computeCombo(days, { ...visual, lines: [] })).toEqual(problem);
  expect(computeCombo(days, { x: 'day', y: ['revenue', 'rate'], money: [] })).toEqual(problem);
  expect(computeCombo(days, { ...visual, lines: ['revenue', 'rate'] })).toEqual(problem);
  expect(computeCombo(days, { ...visual, lines: ['other'] })).toEqual(problem);
  expect(computeCombo(days, { ...visual, y: ['revenue'], lines: ['revenue'] })).toEqual(problem);
});

test('an x or value columns left empty are picked from the result, and the lines still say which are lines', () => {
  const saved = computeCombo(days, visual);
  expect(saved.ok).toBe(true);
  expect(computeCombo(days, { ...visual, x: null })).toEqual(saved);
  expect(computeCombo(days, { ...visual, y: [] })).toEqual(saved);
  expect(computeCombo(days, { ...visual, x: null, y: [] })).toEqual(saved);
});

test('no x or value column asks for them when the result has none to pick; a missing column is named; an empty result is empty', () => {
  expect(computeCombo(result(['a', 'b'], [['p', 'q']]), { ...visual, x: null, y: [] })).toEqual({ ok: false, problem: { kind: 'no_axis' } });
  expect(computeCombo(days, { ...visual, x: 'gone' })).toEqual({ ok: false, problem: { kind: 'missing_column', column: 'gone' } });
  expect(computeCombo(result(['day', 'revenue', 'rate'], []), visual)).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('a nice step is 1, 1.5, 2, 2.5, 3, 4, 5 or 10 times a power of ten, rounded up', () => {
  expect(niceStep(7)).toBe(10);
  expect(niceStep(12)).toBe(15);
  expect(niceStep(40)).toBe(40);
  expect(niceStep(0.0031)).toBeCloseTo(0.004);
  expect(niceStep(0)).toBe(1);
});

test('both axes get the same number of steps, so the right labels sit on the left gridlines', () => {
  expect(axisBounds([49000, 40000], 4)).toEqual({ step: 15000, max: 60000 });
  expect(axisBounds([3.5, 2.5], 4)).toEqual({ step: 1, max: 4 });
});

test('an axis with a negative value has no fixed bounds', () => {
  expect(axisBounds([5, -2], 4)).toBeNull();
});

test('the reason for a second axis names the series whose largest values differ the most', () => {
  expect(secondAxisReason(combo(days))).toEqual({ large: 'revenue', small: 'rate' });
  const reversed = result(['day', 'a', 'b'], [['2026-12-01', 5, 500]]);
  expect(secondAxisReason(combo(reversed, { x: 'day', y: ['a', 'b'], money: [], lines: ['b'] }))).toEqual({ large: 'b', small: 'a' });
});

test('there is no reason to give when the largest values are within 10 times', () => {
  const close = result(['day', 'a', 'b'], [['2026-12-01', 10, 12]]);
  expect(secondAxisReason(combo(close, { x: 'day', y: ['a', 'b'], money: [], lines: ['b'] }))).toBeNull();
});
