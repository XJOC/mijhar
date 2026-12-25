import { expect, test } from 'vitest';

import { findMissing } from './missing';
import { AUTO_PREVIEW_MAX_ROWS } from './autoPreview';
import { applyColumnAction } from './columnActions';
import { isWritten } from './defaultNames';
import { saveMeasure } from './defOps';
import { inOpeningOrder, rowsOf, starters } from './starters';
import { shopSchema } from './testSchema';
import { validateBuilderDef } from './validate';

test('the catalog supplies valid questions, including the actual key of a related table', () => {
  const schema = shopSchema();
  const examples = starters(schema);
  expect(examples.flatMap((def) => def.measures)).toContainEqual({ fn: 'sum', column: { table: 'orders', name: 'total' }, as: 'sum_total' });
  // Named as a person's own choices are, so they follow a change the same way.
  expect(examples.flatMap((def) => [...def.measures, ...def.breakdowns]).filter(isWritten)).toEqual([]);
  expect(examples.some((def) => def.joins[0]?.column === 'customer_id')).toBe(true);
  for (const def of examples) {
    expect(findMissing(def, schema, [])).toEqual([]);
    expect(validateBuilderDef(def)).toEqual([]);
  }
  expect(starters({ tables: [] })).toEqual([]);
});

test('a table opens on its newest rows, unless it has no date or is too large to be read by itself', () => {
  const schema = shopSchema();
  expect(rowsOf('orders', schema)).toMatchObject({ table: 'orders', sort: [{ by: { table: 'orders', name: 'created_at' }, dir: 'desc' }] });
  expect(rowsOf('order_items', schema).sort).toEqual([]);
  const orders = schema.tables.find((table) => table.name === 'orders');
  if (orders) orders.approx_rows = AUTO_PREVIEW_MAX_ROWS + 1;
  expect(rowsOf('orders', schema).sort).toEqual([]);
});

test('an order somebody asks for takes the place of the opening one, and one more joins it', () => {
  const schema = shopSchema();
  const opened = rowsOf('orders', schema);
  const by = (def: typeof opened, name: string, more = false) => {
    const next = applyColumnAction(def, schema, { ref: { table: 'orders', name }, join: null }, { zone: 'sort', more });
    return 'def' in next ? next.def : def;
  };
  expect(inOpeningOrder(opened, schema)).toBe(true);
  const once = by(opened, 'total');
  expect(once.sort).toEqual([{ by: { table: 'orders', name: 'total' }, dir: 'desc' }]);
  expect(inOpeningOrder(once, schema)).toBe(false);
  expect(by(once, 'status', true).sort).toHaveLength(2);
  // A number put in place of the rows takes their order along.
  expect(saveMeasure(opened, null, { fn: 'count', as: 'n' }).sort).toEqual([]);
});
