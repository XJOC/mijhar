import type { BuilderDef } from '../../api/builder';

/** The definition in PROJECT_PLAN section 8, for tests that change one thing at a time. */
export function contractDef(): BuilderDef {
  return {
    version: 1,
    table: 'orders',
    joins: [{ table: 'customers', kind: 'left', from: 'orders', column: 'customer_id', ref_column: 'id' }],
    computed: [{ name: 'net', expr: '`orders`.`total` - `orders`.`discount`', type: 'number' }],
    conditions: [
      { column: { table: 'orders', name: 'status' }, op: 'is', values: ['completed'] },
      { column: { table: 'orders', name: 'created_at' }, op: 'last', unit: 'month', count: 12, current: true },
      { column: { table: 'customers', name: 'city' }, op: 'filter', filter: 'city' },
    ],
    measures: [
      { fn: 'sum', column: { computed: 'net' }, as: 'revenue' },
      { fn: 'count', as: 'orders_count' },
    ],
    breakdowns: [{ column: { table: 'orders', name: 'created_at' }, bucket: 'month', as: 'month' }],
    columns: [],
    sort: [{ by: { result: 'month' }, dir: 'asc' }],
    limit: null,
  };
}

/** A question with a base table and nothing else. */
export function bareDef(table = 'orders'): BuilderDef {
  return {
    version: 1,
    table,
    joins: [],
    computed: [],
    conditions: [],
    measures: [],
    breakdowns: [],
    columns: [],
    sort: [],
    limit: null,
  };
}
