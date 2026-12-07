import { expect, test } from 'vitest';

import type { Cell, QueryResult } from '../../../api/types';
import { computeKpi } from './kpi';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const comparison = ['current_value', 'previous_value'];

test('one column is the value with no change', () => {
  expect(computeKpi(result(['total'], [[1500]]))).toEqual({
    ok: true,
    kpi: { value: 1500, previous: null, change: null },
  });
});

test('one column keeps a large number sent as text as it arrived', () => {
  expect(computeKpi(result(['total'], [['18446744073709551615']]))).toEqual({
    ok: true,
    kpi: { value: '18446744073709551615', previous: null, change: null },
  });
});

test('two columns give the change from the previous value', () => {
  expect(computeKpi(result(comparison, [[125, 100]]))).toEqual({
    ok: true,
    kpi: { value: 125, previous: 100, change: 0.25 },
  });
});

test('two DECIMAL columns sent as text give the change and keep the value as sent', () => {
  expect(computeKpi(result(comparison, [['125.00', '100.00']]))).toEqual({
    ok: true,
    kpi: { value: '125.00', previous: '100.00', change: 0.25 },
  });
  expect(computeKpi(result(comparison, [['-0.50', '-1.00']]))).toEqual({
    ok: true,
    kpi: { value: '-0.50', previous: '-1.00', change: 0.5 },
  });
});

test('the columns may come in either order', () => {
  expect(computeKpi(result(['previous_value', 'current_value'], [[100, 125]]))).toEqual({
    ok: true,
    kpi: { value: 125, previous: 100, change: 0.25 },
  });
});

test('a drop gives a negative change', () => {
  expect(computeKpi(result(comparison, [['80.00', '100.00']]))).toEqual({
    ok: true,
    kpi: { value: '80.00', previous: '100.00', change: -0.2 },
  });
});

test('a rise from a negative previous value is positive', () => {
  expect(computeKpi(result(comparison, [[-50, -100]]))).toEqual({
    ok: true,
    kpi: { value: -50, previous: -100, change: 0.5 },
  });
});

test('a previous value of zero shows the value with no change', () => {
  expect(computeKpi(result(comparison, [[40, 0]]))).toEqual({
    ok: true,
    kpi: { value: 40, previous: 0, change: null },
  });
});

test('a NULL previous or current value shows no change', () => {
  expect(computeKpi(result(comparison, [[40, null]]))).toEqual({
    ok: true,
    kpi: { value: 40, previous: null, change: null },
  });
  expect(computeKpi(result(comparison, [[null, 10]]))).toEqual({
    ok: true,
    kpi: { value: null, previous: 10, change: null },
  });
});

test('no rows is empty', () => {
  expect(computeKpi(result(['total'], []))).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('other column shapes are a configuration problem', () => {
  const problem = { ok: false, problem: { kind: 'kpi_columns' } };
  expect(computeKpi(result(['a', 'b'], [[1, 2]]))).toEqual(problem);
  expect(computeKpi(result([...comparison, 'extra'], [[1, 2, 3]]))).toEqual(problem);
  expect(computeKpi(result([], [[]]))).toEqual(problem);
});
