import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { computeFunnel, type Funnel } from './funnel';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const visual: VisualConfig = { x: 'step', y: ['sessions'], money: [] };
const steps = result(
  ['step', 'sessions'],
  [
    ['زيارة المتجر', 48200],
    ['مشاهدة منتج', 29940],
    ['الإضافة إلى السلة', 8410],
    ['بدء الدفع', 3120],
    ['إتمام الشراء', 1930],
  ],
);

function funnel(from: QueryResult, config: VisualConfig = visual): Funnel {
  const computed = computeFunnel(from, config);
  if (!computed.ok) {
    throw new Error(`expected a funnel, got ${computed.problem.kind}`);
  }
  return computed.funnel;
}

test('steps keep the query order, the first is 100% and every share is of the first', () => {
  const one = funnel(steps);
  expect(one.steps.map((step) => step.name)).toEqual(['زيارة المتجر', 'مشاهدة منتج', 'الإضافة إلى السلة', 'بدء الدفع', 'إتمام الشراء']);
  expect(one.steps[0]?.share).toBe(1);
  expect(one.steps[4]?.share).toBeCloseTo(1930 / 48200);
});

test('each step after the first has its conversion from the step before', () => {
  const one = funnel(steps);
  expect(one.steps[0]?.conversion).toBeNull();
  expect(one.steps[1]?.conversion).toBeCloseTo(29940 / 48200);
  expect(one.steps[2]?.conversion).toBeCloseTo(8410 / 29940);
});

test('the lowest conversion is the biggest drop, and the first of equals wins', () => {
  expect(funnel(steps).worst).toBe(2);
  const tie = result(['step', 'sessions'], [['a', 100], ['b', 50], ['c', 25]]);
  expect(funnel(tie, visual).worst).toBe(1);
});

test('a later step larger than the one before shows its conversion above 100% as it is', () => {
  const one = funnel(result(['step', 'sessions'], [['a', 100], ['b', 40], ['c', 80]]));
  expect(one.steps[2]?.conversion).toBe(2);
  expect(one.steps[2]?.share).toBe(0.8);
  expect(one.worst).toBe(1);
});

test('a single step has no conversion and no drop', () => {
  const one = funnel(result(['step', 'sessions'], [['a', 100]]));
  expect(one.steps).toHaveLength(1);
  expect(one.worst).toBeNull();
});

test('a first step of zero cannot give shares', () => {
  const problem = { ok: false, problem: { kind: 'funnel_first_zero' } };
  expect(computeFunnel(result(['step', 'sessions'], [['a', 0], ['b', 0]]), visual)).toEqual(problem);
  expect(computeFunnel(result(['step', 'sessions'], [['a', null], ['b', 5]]), visual)).toEqual(problem);
});

test('a step after a zero step has no conversion, and a NULL step counts as zero in the shares', () => {
  const one = funnel(result(['step', 'sessions'], [['a', 100], ['b', 0], ['c', 5]]));
  expect(one.steps[2]?.conversion).toBeNull();
  const gap = funnel(result(['step', 'sessions'], [['a', 100], ['b', null]]));
  expect(gap.steps[1]?.share).toBe(0);
  expect(gap.steps[1]?.cell).toBeNull();
});

test('DECIMAL text counts keep their digits as cells and read as numbers', () => {
  const one = funnel(result(['step', 'sessions'], [['a', '100.00'], ['b', '25.00']]));
  expect(one.steps[1]?.cell).toBe('25.00');
  expect(one.steps[1]?.share).toBe(0.25);
});

test('a step or value column left empty is picked from the result', () => {
  const saved = computeFunnel(steps, visual);
  expect(saved.ok).toBe(true);
  expect(computeFunnel(steps, { ...visual, x: null })).toEqual(saved);
  expect(computeFunnel(steps, { ...visual, y: [] })).toEqual(saved);
  expect(computeFunnel(steps, { ...visual, x: null, y: [] })).toEqual(saved);
});

test('a funnel takes one value column of several', () => {
  const two = result(['step', 'sessions', 'users'], [['a', 100, 80], ['b', 50, 40]]);
  expect(funnel(two, { ...visual, x: null, y: [] }).steps.map((step) => step.value)).toEqual([100, 50]);
});

test('no step column or value column asks for them when the result has none to pick; a missing column is named; an empty result is empty', () => {
  expect(computeFunnel(result(['step', 'name'], [['a', 'b']]), { ...visual, x: null, y: [] })).toEqual({ ok: false, problem: { kind: 'no_axis' } });
  expect(computeFunnel(steps, { ...visual, x: 'gone' })).toEqual({ ok: false, problem: { kind: 'missing_column', column: 'gone' } });
  expect(computeFunnel(result(['step', 'sessions'], []), visual)).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('the value column listed in money makes the counts amounts', () => {
  expect(funnel(steps, { ...visual, money: ['sessions'] }).money).toBe(true);
});
