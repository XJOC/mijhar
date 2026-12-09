import { describe, expect, it } from 'vitest';

import { pickGroups, searchGroups } from './columnPicker';
import { shopSchema } from './testSchema';
import { bareDef } from './testDefs';

describe('pickGroups', () => {
  it('lists the base table, then the tables a foreign key reaches, each with the key it is reached by', () => {
    const groups = pickGroups(bareDef(), shopSchema(), 'condition');
    expect(groups.map((g) => [g.role, g.table, g.via])).toEqual([
      ['base', 'orders', null],
      ['related', 'customers', 'customer_id'],
      ['related', 'coupons', 'coupon_id'],
      ['related', 'order_items', 'order_items.order_id'],
    ]);
    expect(groups[1]?.join).toEqual({ table: 'customers', kind: 'left', from: 'orders', column: 'customer_id', ref_column: 'id' });
  });

  it('marks a joined table as joined and leaves it out of the related ones', () => {
    const def = { ...bareDef(), joins: [{ table: 'customers', kind: 'left' as const, from: 'orders', column: 'customer_id', ref_column: 'id' }] };
    const roles = pickGroups(def, shopSchema(), 'condition').map((g) => [g.role, g.table]);
    expect(roles).toContainEqual(['joined', 'customers']);
    expect(roles).not.toContainEqual(['related', 'customers']);
  });

  it('lists computed columns by their declared type', () => {
    const def = { ...bareDef(), computed: [{ name: 'net', expr: '`orders`.`total`', type: 'number' as const }] };
    const computed = pickGroups(def, shopSchema(), 'measure', 'sum').find((g) => g.role === 'computed');
    expect(computed?.columns.map((c) => c.name)).toEqual(['net']);
  });

  it('offers a sum only numbers, a minimum numbers and dates, and a distinct count any kind', () => {
    const names = (fn: 'sum' | 'min' | 'distinct') =>
      pickGroups(bareDef(), shopSchema(), 'measure', fn).find((g) => g.role === 'base')?.columns.map((c) => c.name);
    expect(names('sum')).toEqual(['id', 'customer_id', 'coupon_id', 'total', 'weight']);
    expect(names('min')).toEqual(['id', 'customer_id', 'coupon_id', 'total', 'weight', 'created_at']);
    expect(names('distinct')).toContain('status');
  });

  it('keeps JSON columns out of a breakdown but not out of a condition', () => {
    const schema = shopSchema();
    schema.tables[2]?.columns.push({ name: 'meta', type: 'json', primary_key: false });
    const has = (purpose: 'breakdown' | 'condition') =>
      pickGroups(bareDef(), schema, purpose).find((g) => g.role === 'base')?.columns.some((c) => c.name === 'meta');
    expect(has('breakdown')).toBe(false);
    expect(has('condition')).toBe(true);
  });
});

describe('searchGroups', () => {
  it('keeps the columns whose name holds the text, ignoring case, and drops empty groups', () => {
    const found = searchGroups(pickGroups(bareDef(), shopSchema(), 'condition'), ' CO');
    expect(found.map((g) => [g.table, g.columns.map((c) => c.name)])).toEqual([
      ['orders', ['coupon_id']],
      ['coupons', ['code']],
    ]);
  });
});
