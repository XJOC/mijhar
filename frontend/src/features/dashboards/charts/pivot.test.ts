import { expect, test } from 'vitest';

import type { Cell, QueryResult } from '../../../api/types';
import { computePivot } from './pivot';

const fields = { row: 'region', column: 'month', value: 'sales' };
const columns = ['region', 'month', 'sales'];

function result(rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

function grid(source: QueryResult, axes = fields) {
  const computed = computePivot(source, axes);
  if (!computed.ok) {
    throw new Error(`expected a pivot, got ${computed.problem}`);
  }
  return computed.pivot;
}

const orders = result([
  ['Riyadh', 'Jan', 10],
  ['Riyadh', 'Feb', 0],
  ['Makkah', 'Jan', 5],
]);

test('keeps first appearance, distinguishes zero from a missing pair and transposes the totals', () => {
  const normal = grid(orders);
  expect(normal.rows).toEqual(['Riyadh', 'Makkah']);
  expect(normal.cols).toEqual(['Jan', 'Feb']);
  expect(normal.cells).toEqual([['10', '0'], ['5', null]]);
  expect(normal.totals).toEqual(['10', '5']);
  expect(normal.sums).toEqual(['15', '0']);
  expect(normal.grand).toBe('15');
  const swapped = grid(orders, { ...fields, row: 'month', column: 'region' });
  expect(swapped.cells).toEqual([['10', '5'], ['0', null]]);
  expect(swapped.totals).toEqual(normal.sums);
  expect(swapped.sums).toEqual(normal.totals);
  expect(swapped.grand).toBe(normal.grand);
});

test('dates stand in order on both sides, even when the first rows skip some', () => {
  const skipping = grid(result([['B', '2026-01-01', 2], ['B', '2026-03-01', 1], ['A', '2026-02-01', 3]]));
  expect(skipping.cols).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
  expect(skipping.rows).toEqual(['B', 'A']);
  expect(skipping.cells).toEqual([['2', null, '1'], [null, '3', null]]);
  const side = grid(result([['2026-02', 'A', 1], ['2026-04', 'A', 2], ['2026-03', 'B', 3]]));
  expect(side.rows).toEqual(['2026-02', '2026-03', '2026-04']);
  expect(side.totals).toEqual(['1', '3', '2']);
  // One row holds the later date alone: the other shows which way they go.
  expect(grid(result([['A', '2026-02', 1], ['B', '2026-01', 2], ['B', '2026-02', 3]])).cols).toEqual(['2026-01', '2026-02']);
});

test('the newest first is an order of its own, on either side', () => {
  expect(grid(result([['A', '2026-03', 1], ['B', '2026-03', 2], ['B', '2026-02', 3]])).cols).toEqual(['2026-03', '2026-02']);
  const side = grid(result([['2026-03', 'A', 1], ['2026-03', 'B', 2], ['2026-01', 'A', 3], ['2026-02', 'B', 4]]));
  expect(side.rows).toEqual(['2026-03', '2026-02', '2026-01']);
});

test('binds columns by name and does not mutate the source', () => {
  const source = { ...orders, columns: ['other', 'sales', 'region', 'month'], rows: [['ignored', 8, 'R', 'Jan']] };
  const before = structuredClone(source);
  expect(grid(source)).toMatchObject({ rows: ['R'], cols: ['Jan'], cells: [['8']], grand: '8' });
  expect(source).toEqual(before);
});

test('raw axis labels cannot collide through object keys or separators', () => {
  const p = grid(result([['__proto__', 'constructor', 1], ['a|b', 'c', 2], ['a', 'b|c', 3]]));
  expect(p.duplicate).toBe(false);
  expect(p.totals).toEqual(['1', '2', '3']);
});

test('first pair wins even when its value is NULL, zero, or negative', () => {
  const p = grid(result([
    ['A', 'x', null], ['A', 'x', 9],
    ['B', 'y', 0], ['B', 'y', 10],
    ['C', 'y', -2], ['C', 'y', 8],
  ]));
  expect(p.duplicate).toBe(true);
  expect(p.cells).toEqual([[null, null], [null, '0'], [null, '-2']]);
  expect(p.totals).toEqual([null, '0', '-2']);
  expect(p.sums).toEqual([null, '-2']);
  expect(p.grand).toBe('-2');
});

test('an all-NULL grid has no numeric totals', () => {
  const p = grid(result([['A', 'x', null]]));
  expect(p).toMatchObject({ totals: [null], sums: [null], grand: null, duplicate: false });
});

test('aligns decimal places separately for each row, column and grand total', () => {
  const p = grid(result([
    ['A', 'x', '0.10'], ['A', 'y', '0.20'],
    ['B', 'x', '-0.1'], ['B', 'y', '+1.005'],
  ]));
  expect(p.totals).toEqual(['0.30', '0.905']);
  expect(p.sums).toEqual(['0.00', '1.205']);
  expect(p.grand).toBe('1.205');
});

test.each<[Cell, Cell, string]>([
  [0.1, 0.2, '0.3'],
  [0.1, '-0.10', '0.00'],
  [Number.MAX_SAFE_INTEGER, 2, '9007199254740993'],
  ['18446744073709551615', '0.01', '18446744073709551615.01'],
  ['-999999999999999999.99', '-0.01', '-1000000000000000000.00'],
  [1e-7, '-0.0000002', '-0.0000001'],
  [-1e21, '0.01', '-999999999999999999999.99'],
  [Number.MIN_VALUE, -Number.MIN_VALUE, '0.' + '0'.repeat(324)],
  ['-0.0', 0, '0.0'],
])('sums %s and %s using the digits supplied by the API', (a, b, total) => {
  const p = grid(result([['A', 'x', a], ['B', 'x', b]]));
  expect(p.sums).toEqual([total]);
  expect(p.grand).toBe(total);
});

test.each(['abc', '1e-7', '00', ' ', '1.2.3', true, false, NaN, Infinity, -Infinity, '3'.repeat(1025)])(
  'rejects invalid or oversized measures without returning partial totals (%#)',
  (value) => {
    expect(computePivot(result([['A', 'x', 1], ['A', 'y', value]]), fields)).toEqual({ ok: false, problem: 'value' });
  },
);

test('allows a carry beyond the input size limit without losing the last digit', () => {
  const p = grid(result([['A', 'x', '9'.repeat(1024)], ['A', 'y', 1]]));
  expect(p.grand).toBe('1' + '0'.repeat(1024));
});

test('rejects missing, ambiguous and reused column names', () => {
  for (const names of [['region', 'month'], [...columns, 'month']]) {
    expect(computePivot({ ...orders, columns: names }, fields)).toEqual({ ok: false, problem: 'columns' });
  }
  expect(computePivot(orders, { ...fields, row: 'month' })).toEqual({ ok: false, problem: 'columns' });
});

test('does not silently coerce invalid dimensions or short rows', () => {
  expect(computePivot(result([[true, 'x', 2]]), fields)).toEqual({ ok: false, problem: 'dimension' });
  expect(computePivot(result([['A', null, 2]]), fields)).toEqual({ ok: false, problem: 'dimension' });
  expect(computePivot(result([['A', 'x']]), fields)).toEqual({ ok: false, problem: 'value' });
});

test('an empty or truncated response cannot produce totals', () => {
  expect(computePivot(result([]), fields)).toEqual({ ok: false, problem: 'empty' });
  expect(computePivot({ ...orders, truncated: true }, fields)).toEqual({ ok: false, problem: 'truncated' });
});

test('limits distinct labels on the selected axes, not the number of source rows', () => {
  const rows = Array.from({ length: 12000 }, (_, i) => [String(i % 500), String(Math.floor(i / 500)), '0.01']);
  const p = grid(result(rows));
  expect(p.rows).toHaveLength(500);
  expect(p.cols).toHaveLength(24);
  expect(p.grand).toBe('120.00');
  expect(computePivot(result([...rows, ['500', '0', 1]]), fields)).toEqual({ ok: false, problem: 'rows' });
  expect(computePivot(result([...rows, ['1', '24', 1]]), fields)).toEqual({ ok: false, problem: 'cols' });
});
