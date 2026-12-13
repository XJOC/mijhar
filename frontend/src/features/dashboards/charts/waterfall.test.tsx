import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { computeWaterfall } from './waterfall';

const config: VisualConfig = { x: 'step', y: ['value'], money: ['value'] };

function source(values: Cell[]): QueryResult {
  return { columns: ['value', 'step'], rows: values.map((value, i) => [value, String(i)]), truncated: false };
}

function waterfall(values: Cell[], visual = config, limit?: number) {
  const answer = computeWaterfall(source(values), visual, limit);
  if (!answer.ok) {
    throw new Error(answer.problem);
  }
  return answer.waterfall;
}

test('a bridge crosses zero, closes on the baseline and only change rows have a target', () => {
  const chart = waterfall([12, 5, -20, 7]);
  expect(chart.money).toBe(true);
  expect(chart.steps.map(({ from, to }) => [from, to])).toEqual([[0, 12], [12, 17], [17, -3], [-3, 4], [0, 4]]);
  expect(chart.steps.map((step) => step.category)).toEqual([null, '1', '2', '3', null]);
  expect(chart.steps.map((step) => step.text)).toEqual(['12', '+5', '−20', '+7', '4']);
});

test('the first row can be a change, with no extra closing bar and lower values preferred', () => {
  const chart = waterfall([-2, 4, 0], { ...config, first_is_total: false, end_total: false, better: 'down' });
  expect(chart.steps.map((step) => step.tone)).toEqual(['good', 'bad', 'flat']);
  expect(chart.steps.map((step) => step.category)).toEqual(['0', '1', '2']);
  expect(chart.end).toBe('2');
  expect(chart.start).toBe('0');
});

test('decimal money and large integers are summed before converting to drawing coordinates', () => {
  expect(waterfall(['9007199254740991', '2.00', '-0.01']).end).toBe('9,007,199,254,740,992.99');
  expect(waterfall([0.1, 0.2, '-0.30']).end).toBe('0.00');
  expect(waterfall(['-0.003', '0.001']).end).toBe('−0.002');
});

test('folds the smallest magnitudes, keeps query order and never targets the combined value', () => {
  const chart = waterfall([1, 2, -20, 1, 25, -0.5], config, 5);
  expect(chart.folded).toBe(3);
  expect(chart.steps.map((s) => s.category)).toEqual([null, '2', '4', null, null]);
  expect(chart.steps.map((s) => s.to)).toEqual([1, -19, 6, 8.5, 8.5]);
  expect(chart.end).toBe(waterfall([1, 2, -20, 1, 25, -0.5]).end);
});

test('the 24-bar limit keeps equal changes stable and preserves the first total', () => {
  const chart = waterfall(Array.from({ length: 5000 }, () => 1));
  expect(chart.steps).toHaveLength(24);
  expect(chart.steps[21]?.category).toBe('21');
  expect(chart.folded).toBe(4978);
  expect(chart.end).toBe('5,000');
  expect(waterfall([0, 1, -1, 2], config, 3).steps.map((s) => s.to)).toEqual([0, 2, 2]);
});

test('a missing or ambiguous column, incomplete result or invalid measure never yields a partial balance', () => {
  const valid = source([2, 3]);
  expect(computeWaterfall({ ...valid, truncated: true }, config)).toEqual({ ok: false, problem: 'cut' });
  expect(computeWaterfall(valid, { ...config, x: 'missing' }).ok).toBe(false);
  expect(computeWaterfall(valid, { ...config, x: 'value' }).ok).toBe(false);
  expect(computeWaterfall(valid, { ...config, y: [] }).ok).toBe(false);
  expect(computeWaterfall({ ...valid, columns: ['value', 'step', 'step'] }, config).ok).toBe(false);
  expect(computeWaterfall(source([]), config)).toEqual({ ok: false, problem: 'empty' });
  for (const value of [null, true, Infinity, NaN, 'bad', '1e5', '9'.repeat(400)]) {
    expect(computeWaterfall(source([3, value]), config)).toEqual({ ok: false, problem: 'value' });
  }
});
