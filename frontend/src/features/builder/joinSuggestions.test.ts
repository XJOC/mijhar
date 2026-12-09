import { describe, expect, it } from 'vitest';

import type { BuilderJoin } from '../../api/builder';
import { suggestJoins } from './joinSuggestions';
import { bareDef } from './testDefs';
import { shopSchema } from './testSchema';

describe('suggestJoins', () => {
  it('offers the tables a foreign key reaches, then the tables that point back', () => {
    const suggestions = suggestJoins(bareDef('orders'), shopSchema());
    expect(suggestions).toEqual([
      {
        direction: 'many_to_one',
        join: { table: 'customers', kind: 'left', from: 'orders', column: 'customer_id', ref_column: 'id' },
      },
      {
        direction: 'many_to_one',
        join: { table: 'coupons', kind: 'left', from: 'orders', column: 'coupon_id', ref_column: 'id' },
      },
      {
        direction: 'one_to_many',
        join: { table: 'order_items', kind: 'left', from: 'orders', column: 'id', ref_column: 'order_id' },
      },
    ]);
  });

  it('reads the other direction from the table that is pointed to', () => {
    const suggestions = suggestJoins(bareDef('customers'), shopSchema());
    expect(suggestions).toEqual([
      {
        direction: 'one_to_many',
        join: { table: 'orders', kind: 'left', from: 'customers', column: 'id', ref_column: 'customer_id' },
      },
    ]);
  });

  it('starts from every table in the question and drops the ones already joined', () => {
    const join: BuilderJoin = { table: 'customers', kind: 'inner', from: 'orders', column: 'customer_id', ref_column: 'id' };
    const tables = suggestJoins({ ...bareDef('orders'), joins: [join] }, shopSchema()).map((s) => s.join.table);
    expect(tables).toEqual(['coupons', 'order_items']);
  });

  it('offers each table once, even when two keys lead to it', () => {
    const schema = shopSchema();
    const orders = schema.tables.find((t) => t.name === 'orders');
    orders?.relations.push({ column: 'id', ref_table: 'customers', ref_column: 'id' });
    const tables = suggestJoins(bareDef('orders'), schema).map((s) => s.join.table);
    expect(tables.filter((t) => t === 'customers')).toHaveLength(1);
  });

  it('offers nothing for a table with no keys and nothing pointing to it', () => {
    expect(suggestJoins(bareDef('daily_sales'), shopSchema())).toEqual([]);
  });

  it('offers nothing for a table the schema does not have', () => {
    expect(suggestJoins(bareDef('gone'), shopSchema())).toEqual([]);
  });
});
