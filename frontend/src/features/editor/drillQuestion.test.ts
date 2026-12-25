import { expect, test } from 'vitest';

import { bareDef, contractDef } from '../builder/testDefs';
import { shopSchema } from '../builder/testSchema';
import { cellChoices, drillQuestion, textColumn } from './drillQuestion';

test('a monthly point keeps the filters and joins and includes the last day of February', () => {
  const def = contractDef();
  const detail = drillQuestion(def, shopSchema(), 'month', '2024-02-01');
  expect(detail?.conditions.slice(0, -1)).toEqual(def.conditions);
  expect(detail?.conditions.at(-1)).toMatchObject({ op: 'between', values: ['2024-02-01', '2024-02-29'] });
  expect(detail?.joins).toEqual(def.joins);
  expect(detail?.measures).toEqual([]);
  expect(detail?.sort).toEqual([{ by: { table: 'orders', name: 'created_at' }, dir: 'desc' }]);
  expect(def.measures.length).toBeGreaterThan(0);
  expect(drillQuestion(def, shopSchema(), 'other', '2024-02-01')).toBeNull();
  expect(drillQuestion(def, shopSchema(), 'month', 'invalid')).toBeNull();
});

test('a cell uses the original text, keeps joins and targets the right table', () => {
  const def = bareDef();
  const schema = shopSchema();
  const status = { table: 'orders', name: 'status' };
  expect(textColumn(def, schema, 'status')).toEqual(status);
  expect(textColumn(def, schema, 'id')).toBeNull();
  const { filter, group } = cellChoices(def, status, 'active');
  expect(filter?.conditions).toEqual([{ column: status, op: 'is', values: ['active'] }]);
  expect(group?.measures[0]).toEqual({ fn: 'count', as: 'row_count' });
  expect(group?.breakdowns[0]?.column).toEqual(status);
  def.joins = contractDef().joins;
  const city = { table: 'customers', name: 'city' };
  def.columns = [status, city];
  expect(textColumn(def, schema, 'city')).toEqual(city);
  expect(cellChoices(def, city, 'جدة').group?.joins).toEqual(def.joins);
  expect(textColumn(contractDef(), schema, 'city')).toBeNull();
  expect(def.conditions).toEqual([]);
});

test('a running month includes previous months and a numeric bin excludes its upper bound', () => {
  const def = contractDef();
  def.running = true;
  const detail = drillQuestion(def, shopSchema(), 'month', '2024-02-01');
  expect(detail?.conditions.at(-1)).toMatchObject({ op: 'before', values: ['2024-03-01'] });
  expect(detail?.running).toBeUndefined();
  delete def.running;
  def.breakdowns = [{ column: { table: 'orders', name: 'total' }, bucket: null, as: 'low' }];
  def.bin_width = 10;
  def.any_of = 2;
  const bin = drillQuestion(def, shopSchema(), 'low', '-10');
  expect(bin?.conditions.slice(-2)).toMatchObject([{ op: 'gte', values: ['-10'] }, { op: 'lt', values: ['0'] }]);
  expect(bin?.any_of).toBe(2);
  expect(bin?.bin_width).toBeUndefined();
});
