import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { formatFixed } from './format';
import { computeProgress, type Progress } from './progress';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const visual: VisualConfig = { x: null, y: ['sales'], money: [], goal: { value: '500000' } };

function progress(from: QueryResult, config: VisualConfig = visual): Progress {
  const computed = computeProgress(from, config);
  if (!computed.ok) {
    throw new Error(`expected progress, got ${computed.problem.kind}`);
  }
  return computed.progress;
}

test('the first row against a fixed goal: the share, what remains, and a tick at the track end', () => {
  const one = progress(result(['sales'], [[431200]]));
  expect(one.ratio).toBeCloseTo(0.8624);
  expect(one.over).toBe(false);
  expect(one.remaining).toBe(68800);
  expect(one.fill).toBeCloseTo(0.8624);
  expect(one.goalAt).toBe(1);
  expect(one.overshoot).toBeNull();
});

test('only the first row is read', () => {
  expect(progress(result(['sales'], [[100000], [900000]])).ratio).toBeCloseTo(0.2);
});

test('past the goal the track scale becomes the value and the goal tick moves inward', () => {
  const one = progress(result(['sales'], [[538400]]));
  expect(one.over).toBe(true);
  expect(one.goalAt).toBeCloseTo(500000 / 538400);
  expect(one.fill).toBeCloseTo(500000 / 538400);
  expect(one.overshoot).toBeCloseTo((538400 - 500000) / 500000);
  expect(one.remaining).toBeNull();
  expect(one.tone).toBe('good');
});

test('past the goal with "down" as better is the bad side, as a budget is', () => {
  expect(progress(result(['sales'], [[538400]]), { ...visual, better: 'down' }).tone).toBe('bad');
});

test('exactly the goal is not past it', () => {
  const one = progress(result(['sales'], [[500000]]));
  expect(one.over).toBe(false);
  expect(one.remaining).toBe(0);
  expect(one.ratio).toBe(1);
});

test('the goal can come from a column of the same row', () => {
  const column = { ...visual, goal: { column: 'target' } };
  const one = progress(result(['sales', 'target'], [[250, 1000]]), column);
  expect(one.ratio).toBe(0.25);
  expect(one.goal).toBe(1000);
});

test('DECIMAL text keeps its digits: the value, the goal and what remains', () => {
  const one = progress(result(['sales', 'target'], [['431200.00', '500000.00']]), { ...visual, goal: { column: 'target' } });
  expect(one.ratio).toBeCloseTo(0.8624);
  expect(one.decimals).toBe(2);
  expect(one.remaining).toBe(68800);
  expect(formatFixed(one.remaining ?? 0, one.decimals)).toBe('68,800.00');
});

test('a NULL value has no ratio, no remainder and an empty track', () => {
  const one = progress(result(['sales'], [[null]]));
  expect(one.valueNumber).toBeNull();
  expect(one.ratio).toBeNull();
  expect(one.remaining).toBeNull();
  expect(one.fill).toBe(0);
});

test('a negative value fills nothing', () => {
  expect(progress(result(['sales'], [[-5]])).fill).toBe(0);
});

test('a goal that is missing, zero, negative or not a number asks for a goal above zero', () => {
  const problem = { ok: false, problem: { kind: 'progress_goal' } };
  const rows = result(['sales'], [[10]]);
  expect(computeProgress(rows, { x: null, y: ['sales'], money: [] })).toEqual(problem);
  expect(computeProgress(rows, { ...visual, goal: { value: '0' } })).toEqual(problem);
  expect(computeProgress(rows, { ...visual, goal: { value: '-5' } })).toEqual(problem);
  expect(computeProgress(rows, { ...visual, goal: { value: 'abc' } })).toEqual(problem);
});

test('a goal column with NULL, zero or text in the first row asks for a goal above zero', () => {
  const column = { ...visual, goal: { column: 'target' } };
  const problem = { ok: false, problem: { kind: 'progress_goal' } };
  expect(computeProgress(result(['sales', 'target'], [[10, null]]), column)).toEqual(problem);
  expect(computeProgress(result(['sales', 'target'], [[10, 0]]), column)).toEqual(problem);
  expect(computeProgress(result(['sales', 'target'], [[10, 'soon']]), column)).toEqual(problem);
});

test('a value column left empty is the first numeric column, and the goal column is never the value', () => {
  const saved = computeProgress(result(['sales'], [[431200]]), visual);
  expect(saved.ok).toBe(true);
  expect(computeProgress(result(['sales'], [[431200]]), { ...visual, y: [] })).toEqual(saved);
  expect(computeProgress(result(['region', 'sales'], [['north', 431200]]), { ...visual, y: [] })).toMatchObject({ ok: true, progress: { valueNumber: 431200 } });
  const byColumn = { ...visual, y: [], goal: { column: 'target' } };
  expect(progress(result(['target', 'sales'], [[500000, 431200]]), byColumn).valueNumber).toBe(431200);
});

test('a column the result does not have is named; no numeric column asks for one; an empty result is empty', () => {
  expect(computeProgress(result(['other'], [[1]]), visual)).toEqual({ ok: false, problem: { kind: 'missing_column', column: 'sales' } });
  expect(computeProgress(result(['sales'], [[1]]), { ...visual, goal: { column: 'target' } })).toEqual({
    ok: false,
    problem: { kind: 'missing_column', column: 'target' },
  });
  expect(computeProgress(result(['sales'], [['n/a']]), { ...visual, y: [] })).toEqual({ ok: false, problem: { kind: 'no_value' } });
  expect(computeProgress(result(['sales'], []), visual)).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('the value column listed in money makes the figure and the goal amounts', () => {
  expect(progress(result(['sales'], [[1]]), { ...visual, money: ['sales'] }).money).toBe(true);
});
