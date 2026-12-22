import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { t } from '../../i18n';
import type { BuilderEnv } from './BuilderContext';
import { ColumnShelf } from './ColumnShelf';
import { findMissing } from './missing';
import { shelfSections } from './shelfModel';
import { buildLabelIndex } from './labels';
import { bareDef, contractDef } from './testDefs';
import { shopSchema } from './testSchema';
import { inBuilder, shopLabels } from './testShelf';

function shelf(def: BuilderDef, over: Partial<BuilderEnv> = {}, schema: Schema = shopSchema()): string {
  return renderToStaticMarkup(inBuilder(def, <ColumnShelf onOpen={() => undefined} missing={findMissing(def, schema, [])} />, over, schema));
}

const columns = (html: string) => [...html.matchAll(/data-column="([^"]+)"/g)].map((match) => match[1]);

test('a table lists its columns and those of the linked tables before any is joined', () => {
  const html = shelf(bareDef());
  expect(html).toContain('Shop orders');
  expect(html).toContain(t('shelf.change_table'));
  expect(html).toContain(t('builder.fn.count'));
  expect(columns(html)).toEqual(expect.arrayContaining(['orders.total', 'customers.city', 'coupons.code', 'order_items.qty']));
  expect(html).toContain('Home city');
  expect(html).toContain('customer_id');
  expect(html).toContain(t('builder.computed_add'));
  expect(html).toContain(t('shelf.join_add'));
  expect(html.match(/draggable="true"/g)).toHaveLength(columns(html).length);
  expect(html).not.toContain('data-used');
});

test('used columns are marked, and a joined table says how it is linked and what that does to the rows', () => {
  const def = contractDef();
  def.joins.push({ table: 'order_items', kind: 'left', from: 'orders', column: 'id', ref_column: 'order_id' });
  const html = shelf(def);
  expect(html).toContain('data-used');
  expect(html).toContain(t('shelf.used'));
  expect(html).toContain(t('shelf.edit_join'));
  expect(html).toContain('orders.customer_id = customers.id');
  expect(html).toContain(t('builder.join_effect'));
  expect(html.split(t('builder.join_repeat'))).toHaveLength(2);
  expect(columns(html)).toContain('computed:net');
});

test('a person who may not write expressions gets no computed column to add', () => {
  expect(shelf(bareDef(), { limited: true })).not.toContain(t('builder.computed_add'));
});

test('a later stage says what it reads and offers no other table', () => {
  const def = { ...bareDef('step_1'), source: bareDef() };
  const schema = shopSchema();
  schema.tables.unshift({ name: 'step_1', approx_rows: 5, columns: [{ name: 'total', type: 'decimal', primary_key: false }], relations: [] });
  // Missing parts are found against the database's own schema, not the stage's, so none are passed here.
  const html = renderToStaticMarkup(inBuilder(def, <ColumnShelf onOpen={() => undefined} missing={[]} />, {}, schema));
  expect(html).toContain(t('builder.stage_source'));
  expect(html).toContain('Shop orders');
  expect(columns(html)).toContain('step_1.total');
  expect(html).not.toContain(t('shelf.change_table'));
});

test('a table without columns and a table gone from the database both say so', () => {
  const empty = { tables: [{ name: 'orders', approx_rows: 0, columns: [], relations: [] }] };
  expect(shelf(bareDef(), {}, empty)).toContain(t('shelf.no_columns'));
  const gone = shelf(bareDef('archive'));
  expect(gone).toContain(t('builder.gone'));
  expect(gone).toContain(t('shelf.change_table'));
  expect(gone).not.toContain(t('builder.fn.count'));
});

test('the search reads both names of a column', () => {
  const schema = shopSchema();
  const labels = buildLabelIndex(shopLabels, schema);
  const found = (text: string) => {
    const sections = shelfSections(bareDef(), schema, labels, text);
    return [...sections.base, ...sections.related.flatMap((group) => group.items)].map((item) => item.key);
  };
  expect(found('Home city')).toEqual(['customers.city']);
  expect(found('TOTAL')).toEqual(['orders.total']);
  expect(found('nothing')).toEqual([]);
});
