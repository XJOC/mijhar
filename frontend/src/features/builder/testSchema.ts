import type { Schema, SchemaColumn, SchemaTable } from '../../api/types';

function column(name: string, type: string): SchemaColumn {
  return { name, type, primary_key: name === 'id' };
}

function table(name: string, approxRows: number | null, columns: SchemaColumn[], relations: SchemaTable['relations'] = []): SchemaTable {
  return { name, approx_rows: approxRows, columns, relations };
}

/** Small shop schema: orders point to customers and coupons, order_items point to orders. */
export function shopSchema(): Schema {
  return {
    tables: [
      table('coupons', 50, [column('id', 'int'), column('code', 'varchar')]),
      table('customers', 2000, [column('id', 'int'), column('city', 'varchar'), column('joined_at', 'date')]),
      table(
        'orders',
        90_000,
        [
          column('id', 'bigint'),
          column('customer_id', 'int'),
          column('coupon_id', 'int'),
          column('status', 'varchar'),
          column('total', 'decimal'),
          column('weight', 'double'),
          column('created_at', 'datetime'),
        ],
        [
          { column: 'customer_id', ref_table: 'customers', ref_column: 'id' },
          { column: 'coupon_id', ref_table: 'coupons', ref_column: 'id' },
        ],
      ),
      table(
        'order_items',
        400_000,
        [column('id', 'bigint'), column('order_id', 'bigint'), column('qty', 'int')],
        [{ column: 'order_id', ref_table: 'orders', ref_column: 'id' }],
      ),
      table('daily_sales', null, [column('day', 'date'), column('amount', 'decimal')]),
    ],
  };
}
