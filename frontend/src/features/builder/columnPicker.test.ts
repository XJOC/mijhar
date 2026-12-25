import { describe, expect, it } from 'vitest';

import { keysLast, pickGroups, searchGroups } from './columnPicker';
import { buildLabelIndex } from './labels';
import { shopSchema } from './testSchema';
import { bareDef } from './testDefs';
import { shopLabels } from './testShelf';

describe('pickGroups', () => {
  it('lists the base table, then the tables a foreign key reaches, each with the join it brings', () => {
    const groups = pickGroups(bareDef(), shopSchema(), 'condition');
    expect(groups.map((g) => [g.role, g.table, g.join?.column ?? null])).toEqual([
      ['base', 'orders', null],
      ['related', 'customers', 'customer_id'],
      ['related', 'coupons', 'coupon_id'],
      ['related', 'order_items', 'id'],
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

describe('keysLast', () => {
  it('puts what says something before the keys, each in its own order', () => {
    const [orders] = pickGroups(bareDef(), shopSchema(), 'condition');
    expect(keysLast(orders?.columns ?? [], shopSchema()).map((c) => c.name)).toEqual(['status', 'total', 'weight', 'created_at', 'id', 'customer_id', 'coupon_id']);
  });
});

describe('searchGroups', () => {
  const schema = shopSchema();
  const search = (text: string, labels = shopLabels) =>
    searchGroups(pickGroups(bareDef(), schema, 'condition'), text, buildLabelIndex(labels, schema)).map((g) => [g.table, g.columns.map((c) => c.name)]);

  it('finds a column by its own name, ignoring case, and drops the tables with nothing found', () => {
    expect(search(' STAT')).toEqual([['orders', ['status']]]);
    expect(search('customer id')).toEqual([['orders', ['customer_id']]]);
    expect(search('nothing')).toEqual([]);
  });

  it('finds a column by the name the admin gave it, however its letters are written', () => {
    expect(search('amount')).toEqual([['orders', ['total']]]);
    const arabic = { tables: [{ name: 'orders', label: 'الطلبات', columns: [{ name: 'total', label: 'الإجمالي' }] }] };
    expect(search('اجمالي', arabic)).toEqual([['orders', ['total']]]);
  });

  it("shows all of another table found by its name, and not all of the question's own", () => {
    expect(search('shop customers')).toEqual([['customers', ['id', 'city', 'joined_at']]]);
    expect(search('shop orders')).toEqual([]);
  });
});
