import { describe, expect, it } from 'vitest';

import type { Cell, TableColumn } from '../api/types';
import { nextSort, sortRows, type ColumnSort } from './tableSort';

/** One column's cells in the order a sort leaves them in. */
function sorted(cells: readonly Cell[], dir: ColumnSort['dir'], columns?: readonly TableColumn[]): Cell[] {
  const result = { columns: ['value'], rows: cells.map((cell) => [cell]), truncated: false };
  return sortRows(result, { column: 'value', dir }, columns).rows.map(([cell]) => cell ?? null);
}

describe('nextSort', () => {
  it('cycles ascending, descending, unsorted', () => {
    const first = nextSort(null, 'id');
    expect(first).toEqual({ column: 'id', dir: 'asc' });
    const second = nextSort(first, 'id');
    expect(second).toEqual({ column: 'id', dir: 'desc' });
    expect(nextSort(second, 'id')).toBeNull();
  });

  it('starts another column at ascending', () => {
    expect(nextSort({ column: 'id', dir: 'desc' }, 'customer_id')).toEqual({ column: 'customer_id', dir: 'asc' });
  });
});

describe('sortRows', () => {
  it('orders numbers by size, those sent as text included', () => {
    expect(sorted([10, 9, -3, 100], 'asc')).toEqual([-3, 9, 10, 100]);
    expect(sorted(['10.50', '9.75', '-3.00', '100.00'], 'asc')).toEqual(['-3.00', '9.75', '10.50', '100.00']);
    // A BIGINT UNSIGNED comes as a number up to 2^53, and as text past it.
    expect(sorted(['18446744073709551615', 7, '9007199254740993', 12], 'desc')).toEqual(['18446744073709551615', '9007199254740993', 12, 7]);
  });

  it('tells apart long numbers that one double stands for', () => {
    expect(Number('9007199254740993')).toBe(Number('9007199254740992'));
    expect(sorted(['9007199254740993', '9007199254740992'], 'asc')).toEqual(['9007199254740992', '9007199254740993']);
    expect(sorted(['-1234567890123456.7892', '-1234567890123456.789'], 'asc')).toEqual(['-1234567890123456.7892', '-1234567890123456.789']);
    expect(sorted(['12345678901234567890.02', '12345678901234567890.1'], 'desc')).toEqual(['12345678901234567890.1', '12345678901234567890.02']);
  });

  it('keeps NULL last both ways', () => {
    expect(sorted([null, 2, null, 1], 'asc')).toEqual([1, 2, null, null]);
    expect(sorted([null, 1, null, 2], 'desc')).toEqual([2, 1, null, null]);
    expect(sorted([null, null], 'asc')).toEqual([null, null]);
  });

  it('orders dates by time, down to the fraction of a second', () => {
    expect(sorted(['2026-12-10', '2025-12-31', '2026-02-01'], 'asc')).toEqual(['2025-12-31', '2026-02-01', '2026-12-10']);
    const times = ['2026-12-06T17:58:12.25', '2026-12-06T17:58:12.5', '2026-12-06T17:58:12', '2026-12-06T09:00:00'];
    expect(sorted(times, 'desc')).toEqual([times[1], times[0], times[2], times[3]]);
  });

  it("orders words by the page's alphabet, and numbers inside them by size", () => {
    expect(sorted(['مكة', 'الرياض', 'جدة', 'أبها'], 'asc')).toEqual(['أبها', 'الرياض', 'جدة', 'مكة']);
    expect(sorted(['SKU-10', 'SKU-2', 'sku-1'], 'asc')).toEqual(['sku-1', 'SKU-2', 'SKU-10']);
    // One cell that is no number makes the column text, and a code with a leading zero is one.
    expect(sorted(['0501', '12', '7'], 'asc')).toEqual(['7', '12', '0501']);
  });

  it('orders a column that is written as words by those words', () => {
    const status = { name: 'value', hidden: false, values: { paid: 'مدفوع', new: 'جديد', late: 'متأخر' } };
    expect(sorted(['paid', 'late', 'new'], 'asc', [status])).toEqual(['new', 'late', 'paid']);
    const code = { name: 'value', hidden: false, values: { 1: 'مكتمل', 2: 'ملغي', 3: 'جديد' } };
    expect(sorted([1, 2, 3], 'asc', [code])).toEqual([3, 1, 2]);
  });

  it('puts no before yes', () => {
    expect(sorted([true, false, null, true], 'asc')).toEqual([false, true, true, null]);
  });

  it('keeps equal rows as the query left them, both ways', () => {
    const result = { columns: ['city', 'total'], rows: [['ج', 5], ['ب', 7], ['أ', 5]], truncated: false };
    expect(sortRows(result, { column: 'total', dir: 'asc' }).rows).toEqual([['ج', 5], ['أ', 5], ['ب', 7]]);
    expect(sortRows(result, { column: 'total', dir: 'desc' }).rows).toEqual([['ب', 7], ['ج', 5], ['أ', 5]]);
  });

  it('is the result itself with no order, or after the column has gone', () => {
    const result = { columns: ['city'], rows: [['ب'], ['أ']], truncated: true };
    expect(sortRows(result, null)).toBe(result);
    expect(sortRows(result, { column: 'total', dir: 'asc' })).toBe(result);
    const ordered = sortRows(result, { column: 'city', dir: 'asc' });
    expect(ordered).toEqual({ columns: ['city'], rows: [['أ'], ['ب']], truncated: true });
    expect(result.rows).toEqual([['ب'], ['أ']]);
  });
});
