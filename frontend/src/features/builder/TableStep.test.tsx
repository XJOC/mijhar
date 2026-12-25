import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { BuilderDef, JoinKind } from '../../api/builder';
import type { Schema } from '../../api/types';
import { t } from '../../i18n';
import type { BuilderEnv } from './BuilderContext';
import { findMissing } from './missing';
import { TableStep } from './TableStep';
import { bareDef, contractDef } from './testDefs';
import { shopSchema } from './testSchema';
import { inBuilder } from './testShelf';

function step(def: BuilderDef, over: Partial<BuilderEnv> = {}, schema: Schema = shopSchema(), missing = findMissing(def, schema, [])): string {
  return renderToStaticMarkup(inBuilder(def, <TableStep openKey={null} onOpen={() => undefined} missing={missing} />, over, schema));
}

test('plain rows name their table and which of its columns they show, and offer another table and a computed column', () => {
  const html = step(bareDef());
  expect(html).toContain('Shop orders');
  expect(html).toContain(t('shelf.all_columns'));
  expect(html).toContain(t('shelf.join_add'));
  expect(html).toContain(t('builder.computed_add'));
  const two = step({ ...bareDef(), columns: [{ table: 'orders', name: 'id' }, { table: 'orders', name: 'total' }] });
  expect(two).toContain(t('desk.columns.two'));
  expect(two).not.toContain(t('shelf.all_columns'));
});

test('a question that calculates shows no choice of columns, but each table tied to it and each computed column', () => {
  const def = contractDef();
  def.joins.push({ table: 'order_items', kind: 'left', from: 'orders', column: 'id', ref_column: 'order_id' });
  const html = step(def);
  expect(html).not.toContain(t('shelf.all_columns'));
  expect(html).toContain('Shop customers');
  expect(html).toContain('order_items');
  expect(html).toContain('<bdi>net</bdi>');
  // Only the table that may repeat a row warns.
  expect(html.split(t('builder.join_repeat'))).toHaveLength(2);
});

test('a joined table says when rows are left out, and nothing when every row is kept', () => {
  const joined = (kind: JoinKind) => step({ ...bareDef(), joins: [{ table: 'customers', kind, from: 'orders', column: 'customer_id', ref_column: 'id' }] });
  expect(joined('inner')).toContain(`: ${t('builder.join_hits')}`);
  expect(joined('right_outer')).toContain(`: ${t('builder.keep_right')}`);
  for (const words of [t('builder.join_hits'), t('builder.keep_right')]) expect(joined('left')).not.toContain(words);
});

test('a person who may not write expressions reads a computed column and cannot open it or add one', () => {
  expect(step(bareDef(), { limited: true })).not.toContain(t('builder.computed_add'));
  const buttons = (html: string) => (html.match(/<button.*?<\/button>/g) ?? []).filter((button) => button.includes('<bdi>net</bdi>'));
  const def = contractDef();
  expect(step(def, { limited: true })).toContain('<bdi>net</bdi>');
  expect(buttons(step(def, { limited: true }))).toHaveLength(0);
  expect(buttons(step(def))).toHaveLength(1);
});

test('a later stage says what it reads and offers no table to change', () => {
  const def = { ...bareDef('step_1'), source: bareDef() };
  const schema = shopSchema();
  schema.tables.unshift({ name: 'step_1', approx_rows: 5, columns: [{ name: 'total', type: 'decimal', primary_key: false }], relations: [] });
  // Missing parts are found against the database's own schema, not the stage's, so none are passed here.
  const html = step(def, {}, schema, []);
  expect(html).toContain(t('builder.stage_source'));
  expect(html).not.toContain('step_1');
});

test('a table gone from the database is struck through and says so', () => {
  const html = step(bareDef('archive'));
  expect(html).toContain('line-through');
  expect(html).toContain('bg-down-wash text-down');
  expect(html).toContain(t('builder.missing_table').split('{table}')[0] ?? '');
});
