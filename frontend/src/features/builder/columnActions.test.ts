import { describe, expect, it, test } from 'vitest';

import type { BuilderJoin } from '../../api/builder';
import { applyColumnAction, columnActions, countRows, type PickedColumn } from './columnActions';
import { emptyDef, withTable } from './defOps';
import { shopSchema } from './testSchema';

const schema = shopSchema();
const orders = withTable(emptyDef(), 'orders');
const own = (name: string): PickedColumn => ({ ref: { table: 'orders', name }, join: null });
const toCustomers: BuilderJoin = { table: 'customers', kind: 'left', from: 'orders', column: 'customer_id', ref_column: 'id' };
const words = (column: PickedColumn) => columnActions(orders, schema, column).map((action) => (action.zone === 'measure' ? action.fn : action.zone));

describe('columnActions', () => {
  it('adds up an amount and only counts a key', () => {
    expect(words(own('total'))).toEqual(['sum', 'avg', 'max', 'min', 'distinct', 'breakdown', 'condition', 'sort']);
    expect(words(own('customer_id'))).toEqual(['distinct', 'breakdown', 'condition', 'sort']);
    expect(words(own('id'))).toEqual(['distinct', 'breakdown', 'condition', 'sort']);
  });

  it('offers a text column its groups and its different values', () => {
    expect(words(own('status'))).toEqual(['distinct', 'breakdown', 'condition', 'sort']);
  });

  it('leaves the plain sort out once there is a summary', () => {
    const summed = applyColumnAction(orders, schema, own('total'), { zone: 'measure', fn: 'sum' });
    expect('def' in summed && columnActions(summed.def, schema, own('status')).some((action) => action.zone === 'sort')).toBe(false);
    expect('def' in summed && summed.def.measures).toHaveLength(1);
  });
});

describe('applyColumnAction', () => {
  it('groups a date by month and sorts by it', () => {
    const result = applyColumnAction(orders, schema, own('created_at'), { zone: 'breakdown' });
    expect('def' in result && result.def.breakdowns).toEqual([{ column: { table: 'orders', name: 'created_at' }, bucket: 'month', as: 'month' }]);
    expect('def' in result && result.def.sort).toEqual([{ by: { result: 'month' }, dir: 'asc' }]);
  });

  it('brings the join with a column of a related table', () => {
    const city: PickedColumn = { ref: { table: 'customers', name: 'city' }, join: toCustomers };
    const result = applyColumnAction(orders, schema, city, { zone: 'breakdown' });
    expect('def' in result && result.def.joins).toEqual([toCustomers]);
    expect('def' in result && result.def.breakdowns.map((breakdown) => breakdown.column)).toEqual([city.ref]);
  });

  it('opens the editor of a choice the question already has instead of adding a twin', () => {
    const def = { ...orders, measures: [{ fn: 'sum' as const, column: own('total').ref, as: 'sum_total' }], breakdowns: [{ column: own('status').ref, bucket: null, as: 'status' }] };
    expect(applyColumnAction(def, schema, own('total'), { zone: 'measure', fn: 'sum' })).toEqual({ open: { kind: 'measure', index: 0 } });
    expect(applyColumnAction(def, schema, own('status'), { zone: 'breakdown' })).toEqual({ open: { kind: 'break', index: 0 } });
    // Another function of the same column is another choice.
    const average = applyColumnAction(def, schema, own('total'), { zone: 'measure', fn: 'avg' });
    expect('def' in average && average.def.measures.map((measure) => measure.fn)).toEqual(['sum', 'avg']);
  });

  it('sorts from the end a person looks at first, and turns an order the question already has', () => {
    const sorted = (name: string) => applyColumnAction(orders, schema, own(name), { zone: 'sort' });
    const by = (name: string, dir: 'asc' | 'desc') => ({ def: { ...orders, sort: [{ by: own(name).ref, dir }] } });
    expect(sorted('total')).toEqual(by('total', 'desc'));
    expect(sorted('status')).toEqual(by('status', 'asc'));
    const named = by('status', 'asc').def;
    expect(applyColumnAction(named, schema, own('status'), { zone: 'sort' })).toEqual({ open: { kind: 'sort', index: 0 } });
    // Another column is the order now, and one more settles the ties of the first.
    expect(applyColumnAction(named, schema, own('total'), { zone: 'sort' })).toEqual(by('total', 'desc'));
    expect(applyColumnAction(named, schema, own('total'), { zone: 'sort', more: true })).toEqual({ def: { ...named, sort: [...named.sort, ...by('total', 'desc').def.sort] } });
  });

  it('asks for the value of a condition and changes nothing yet', () => {
    const result = applyColumnAction(orders, schema, own('status'), { zone: 'condition' });
    expect('open' in result && result.open.kind).toBe('cond');
  });
});

test('a count needs no column: it is added at once, and a second press opens the one there is', () => {
  const counted = countRows(orders);
  expect('def' in counted && counted.def.measures).toEqual([{ fn: 'count', as: 'count' }]);
  expect('def' in counted && countRows(counted.def)).toEqual({ open: { kind: 'measure', index: 0 } });
});
