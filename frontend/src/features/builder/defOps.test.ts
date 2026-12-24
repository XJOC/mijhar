import { describe, expect, it } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import {
  emptyDef,
  removeBreakdown,
  removeComputed,
  removeJoin,
  removeMeasure,
  saveBreakdown,
  saveMeasure,
  uniqueName,
  withReading,
  withTable,
} from './defOps';
import { bareDef, contractDef } from './testDefs';
import { validateBuilderDef } from './validate';

function twoJoins(): BuilderDef {
  return {
    ...bareDef(),
    joins: [
      { table: 'customers', kind: 'left', from: 'orders', column: 'customer_id', ref_column: 'id' },
      { table: 'cities', kind: 'left', from: 'customers', column: 'city_id', ref_column: 'id' },
    ],
    conditions: [
      { column: { table: 'cities', name: 'name' }, op: 'is', values: ['Riyadh'] },
      { column: { table: 'orders', name: 'status' }, op: 'is', values: ['paid'] },
    ],
    measures: [{ fn: 'distinct', column: { table: 'customers', name: 'id' }, as: 'buyers' }],
    breakdowns: [{ column: { table: 'cities', name: 'name' }, bucket: null, as: 'city' }],
    sort: [{ by: { result: 'city' }, dir: 'asc' }],
  };
}

describe('removing a join', () => {
  it('takes the joins that hang from it and every choice that used their columns', () => {
    const next = removeJoin(twoJoins(), 0);
    expect(next.joins).toEqual([]);
    expect(next.conditions).toEqual([{ column: { table: 'orders', name: 'status' }, op: 'is', values: ['paid'] }]);
    expect(next.measures).toEqual([]);
    expect(next.breakdowns).toEqual([]);
    expect(next.sort).toEqual([]);
    expect(validateBuilderDef(next)).toEqual([]);
  });

  it('keeps a join that does not depend on the removed one', () => {
    const next = removeJoin(twoJoins(), 1);
    expect(next.joins.map((j) => j.table)).toEqual(['customers']);
    expect(next.measures).toHaveLength(1);
    expect(next.breakdowns).toEqual([]);
  });
});

describe('removing a computed column', () => {
  it('takes the measure that read it and the sort by that measure', () => {
    const def = { ...contractDef(), sort: [{ by: { result: 'revenue' }, dir: 'desc' as const }] };
    const next = removeComputed(def, 0);
    expect(next.measures.map((m) => m.as)).toEqual(['orders_count']);
    expect(next.sort).toEqual([]);
    expect(validateBuilderDef(next)).toEqual([]);
  });
});

describe('the summary and the row columns', () => {
  it('a measure clears the row columns and the sorts by a plain column', () => {
    const def: BuilderDef = {
      ...bareDef(),
      columns: [{ table: 'orders', name: 'id' }],
      sort: [{ by: { table: 'orders', name: 'id' }, dir: 'desc' }],
    };
    const next = saveMeasure(def, null, { fn: 'count', as: 'n' });
    expect(next.columns).toEqual([]);
    expect(next.sort).toEqual([]);
    expect(validateBuilderDef(next)).toEqual([]);
  });

  it('removing the last summary choice drops the sort by its result', () => {
    const def = saveBreakdown(bareDef(), null, { column: { table: 'orders', name: 'created_at' }, bucket: 'month', as: 'month' });
    expect(def.sort).toEqual([{ by: { result: 'month' }, dir: 'asc' }]);
    expect(removeBreakdown(def, 0).sort).toEqual([]);
  });

  it('renaming a measure moves the sort that follows it', () => {
    const def = saveMeasure(bareDef(), null, { fn: 'count', as: 'n' });
    const sorted = { ...def, sort: [{ by: { result: 'n' }, dir: 'desc' as const }] };
    expect(saveMeasure(sorted, 0, { fn: 'count', as: 'total' }).sort).toEqual([{ by: { result: 'total' }, dir: 'desc' }]);
    expect(removeMeasure(sorted, 0).sort).toEqual([]);
  });
});

describe('the first date breakdown', () => {
  const byDate = { column: { table: 'orders', name: 'created_at' }, bucket: 'day' as const, as: 'day' };

  it('brings an ascending sort on itself, once', () => {
    const one = saveBreakdown(bareDef(), null, byDate);
    expect(one.sort).toEqual([{ by: { result: 'day' }, dir: 'asc' }]);
    const two = saveBreakdown(one, null, { ...byDate, as: 'day_2' });
    expect(two.sort).toHaveLength(1);
  });

  it('brings none for a breakdown by a plain column', () => {
    const next = saveBreakdown(bareDef(), null, { column: { table: 'orders', name: 'status' }, bucket: null, as: 'status' });
    expect(next.sort).toEqual([]);
  });
});

describe('the base table', () => {
  it('a different table starts a question with nothing carried over', () => {
    const next = withTable(contractDef(), 'products');
    expect(next).toEqual({ ...emptyDef(), table: 'products' });
  });

  it('the same table changes nothing', () => {
    const def = contractDef();
    expect(withTable(def, 'orders')).toBe(def);
  });
});

describe('uniqueName', () => {
  it('adds a number only when the name is taken', () => {
    expect(uniqueName('month', [])).toBe('month');
    expect(uniqueName('month', ['month'])).toBe('month_2');
    expect(uniqueName('month', ['month', 'month_2'])).toBe('month_3');
  });

  it('keeps the name within 64 characters', () => {
    const long = 'x'.repeat(80);
    expect(Array.from(uniqueName(long, [long.slice(0, 56)])).length).toBeLessThanOrEqual(64);
  });
});

it('ranges and running totals belong to a question with one breakdown, and leave with it', () => {
  const orders = withTable(emptyDef(), 'orders');
  const column = (name: string) => ({ table: 'orders', name });
  const counted = saveMeasure(orders, null, { fn: 'count', as: 'n' });
  const split = saveBreakdown(counted, null, { column: column('total'), bucket: null, as: 'total' });
  const read = withReading(split, { bin_width: 100, running: true });
  expect(read).toMatchObject({ bin_width: 100, running: true });
  expect(withReading(read, {})).not.toHaveProperty('bin_width');
  expect(withReading(read, {})).not.toHaveProperty('running');
  const two = saveBreakdown(read, null, { column: column('status'), bucket: null, as: 'status' });
  expect(two).not.toHaveProperty('bin_width');
  expect(two).not.toHaveProperty('running');
});
