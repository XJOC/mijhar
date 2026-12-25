import { expect, test } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import { t } from '../../i18n';
import type { BuilderEnv } from './BuilderContext';
import { emptyDef, saveBreakdown, saveMeasure, withTable } from './defOps';
import { buildLabelIndex } from './labels';
import { sortTargets, sortWords } from './sortWords';
import { shopSchema } from './testSchema';
import { shopLabels } from './testShelf';

const schema = shopSchema();
const labels = buildLabelIndex(shopLabels, schema);
const env = (def: BuilderDef): BuilderEnv => ({ def, schema, labels, projectId: 1, filters: [], admin: true });
const rows = withTable(emptyDef(), 'orders');
const column = (name: string) => ({ table: 'orders', name });
const summed = saveMeasure(rows, null, { fn: 'sum', column: column('total'), as: 'sum' });

test('an order is said by what comes first, for what the column holds', () => {
  const def = saveBreakdown(summed, null, { column: column('status'), bucket: null, as: 'status' });
  const targets = sortTargets(env(def));
  // The one number and the one name of the answer need no name of their own.
  expect(sortWords({ by: { result: 'sum' }, dir: 'desc' }, targets)).toBe(t('builder.first_largest'));
  expect(sortWords({ by: { result: 'sum' }, dir: 'asc' }, targets)).toBe(t('builder.first_smallest'));
  expect(sortWords({ by: { result: 'status' }, dir: 'asc' }, targets)).toBe(t('builder.first_a'));
});

test('dates put the newest first, and a computed first date is a date', () => {
  const byMonth = saveBreakdown(summed, null, { column: column('created_at'), bucket: 'month', as: 'month' });
  expect(sortWords({ by: { result: 'month' }, dir: 'desc' }, sortTargets(env(byMonth)))).toBe(t('builder.first_newest'));
  const first = saveMeasure(rows, null, { fn: 'min', column: column('created_at'), as: 'first' });
  expect(sortWords({ by: { result: 'first' }, dir: 'asc' }, sortTargets(env(first)))).toBe(t('builder.first_oldest'));
});

test('two of a kind are told apart by name, and an order by something gone keeps the name it had', () => {
  const two = saveMeasure(summed, null, { fn: 'count', as: 'n' });
  const targets = sortTargets(env(two));
  expect(sortWords({ by: { result: 'n' }, dir: 'desc' }, targets)).toMatch(new RegExp(`: ${t('builder.first_largest')}$`));
  expect(sortWords({ by: { result: 'gone' }, dir: 'desc' }, targets)).toBe('gone');
  // Plain rows go by their columns: the only date alone, a number among others by the admin's name.
  const plain = sortTargets(env(rows));
  expect(sortWords({ by: column('created_at'), dir: 'desc' }, plain)).toBe(t('builder.first_newest'));
  expect(sortWords({ by: column('total'), dir: 'desc' }, plain)).toBe(`Order amount: ${t('builder.first_largest')}`);
});

test('an answer is ordered from its largest number, and along its months and names', () => {
  const byMonth = saveBreakdown(summed, null, { column: column('created_at'), bucket: 'month', as: 'month' });
  expect(sortTargets(env(byMonth)).map(({ key, dir }) => [key, dir])).toEqual([['r:sum', 'desc'], ['r:month', 'asc']]);
  const starts = new Map(sortTargets(env(rows)).map(({ key, dir }) => [key, dir]));
  expect(starts.get('c:orders.created_at')).toBe('desc');
  expect(starts.get('c:orders.status')).toBe('asc');
});
