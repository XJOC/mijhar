import { describe, expect, it } from 'vitest';

import type { BuilderJoin } from '../../api/builder';
import { applyColumnAction, columnActions, type PickedColumn } from './columnActions';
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

  it('asks for the value of a condition and changes nothing yet', () => {
    const result = applyColumnAction(orders, schema, own('status'), { zone: 'condition' });
    expect('open' in result && result.open.kind).toBe('cond');
  });
});
