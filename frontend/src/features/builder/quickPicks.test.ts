import { expect, test } from 'vitest';

import type { BuilderEnv } from './BuilderContext';
import { buildLabelIndex } from './labels';
import { quickBreakdowns, quickConditions, quickMeasures } from './quickPicks';
import { bareDef } from './testDefs';
import { shopSchema } from './testSchema';
import { shopLabels } from './testShelf';
import { validateBuilderDef } from './validate';

const env = (table: string): BuilderEnv => ({ def: bareDef(table), schema: shopSchema(), labels: buildLabelIndex(shopLabels, shopSchema()), projectId: 1, filters: [], admin: true });

test('a table with an amount, a date and a column of words has a choice of each, and a key is never one', () => {
  expect(quickMeasures(env('orders')).map(({ item }) => item)).toMatchObject([{ fn: 'count' }, { fn: 'sum', column: { table: 'orders', name: 'total' } }]);
  expect(quickBreakdowns(env('orders')).map(({ item }) => item)).toMatchObject([
    { column: { table: 'orders', name: 'created_at' }, bucket: 'month' },
    { column: { table: 'orders', name: 'status' }, bucket: null },
  ]);
  expect(quickConditions(env('orders')).map(({ item }) => item)).toMatchObject([{ op: 'last', unit: 'month', count: 1 }, { op: 'last', unit: 'month', count: 12 }]);
});

test('each choice makes a question that can run', () => {
  const orders = env('orders');
  for (const { def } of [...quickMeasures(orders), ...quickBreakdowns(orders), ...quickConditions(orders)]) expect(validateBuilderDef(def)).toEqual([]);
});

test('a table with neither an amount nor a date offers only what it has', () => {
  expect(quickMeasures(env('coupons')).map(({ item }) => item.fn)).toEqual(['count']);
  expect(quickConditions(env('coupons'))).toEqual([]);
});
