import { expect, test } from 'vitest';

import type { Cell, QueryResult } from '../../../api/types';
import { computeKpi, isAmount, severalNumbers } from './kpi';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const comparison = ['current_value', 'previous_value'];

// A card that names no column of its own.
const whole = { y: [] };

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

test('other columns are numbers of their own, by the names and in the order the person gave them', () => {
  const two = result(['sum_total', 'n'], [['7744821.69', 41]]);
  expect(severalNumbers(two, whole)).toEqual([
    { column: 'sum_total', name: 'sum_total', cell: '7744821.69' },
    { column: 'n', name: 'n', cell: 41 },
  ]);
  const names = [{ name: 'n', label: 'Orders', hidden: false }, { name: 'sum_total', label: 'Sales', hidden: false }];
  expect(severalNumbers(two, { y: ['sum_total', 'n'], table_columns: names })).toEqual([
    { column: 'n', name: 'Orders', cell: 41 },
    { column: 'sum_total', name: 'Sales', cell: '7744821.69' },
  ]);
});

test('one number, alone or beside what it is measured against, is not several', () => {
  expect(severalNumbers(result(['total'], [[1500]]), whole)).toBeNull();
  expect(severalNumbers(result(comparison, [[125, 100]]), whole)).toBeNull();
  expect(severalNumbers(result(['a', 'b'], []), whole)).toBeNull();
});

test('a column called current_value is the number whatever stands beside it, as an alert and an email read it', () => {
  const row = result(['id', 'current_value'], [[7, 12]]);
  expect(severalNumbers(row, whole)).toBeNull();
  expect(computeKpi(row)).toEqual({ ok: true, kpi: { value: 12, previous: null, change: null } });
  const more = result(['day', ...comparison], [['2026-12-01', 125, 100]]);
  expect(severalNumbers(more, whole)).toBeNull();
  expect(computeKpi(more)).toEqual({ ok: true, kpi: { value: 125, previous: 100, change: 0.25 } });
  expect(isAmount(more.columns, { y: [], money: ['previous_value'] })).toBe(true);
  // The column the card names comes first.
  expect(computeKpi(row, ['id'])).toEqual({ ok: true, kpi: { value: 7, previous: null, change: null } });
});

test('a card that names one column of its row shows that number alone, and its amount is its own', () => {
  const row = result(['day', 'revenue', 'orders'], [['2026-12-01', '339614.50', 12]]);
  expect(severalNumbers(row, { y: ['revenue'] })).toBeNull();
  expect(computeKpi(row, ['revenue'])).toEqual({ ok: true, kpi: { value: '339614.50', previous: null, change: null } });
  expect(isAmount(row.columns, { y: ['revenue'], money: ['revenue'] })).toBe(true);
  expect(isAmount(row.columns, { y: ['orders'], money: ['revenue'] })).toBe(false);
  // A name the query no longer returns chooses nothing.
  expect(severalNumbers(row, { y: ['gone'] })).toHaveLength(3);
});
