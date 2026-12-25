import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { BuilderDef, ColumnRef } from '../../api/builder';
import { t } from '../../i18n';
import { columnItem, type ColumnItem } from './columnItem';
import { ColumnActionList, chosenEditor } from './ColumnMenu';
import { buildLabelIndex } from './labels';
import { bareDef, contractDef } from './testDefs';
import { shopSchema } from './testSchema';
import { inBuilder, shopLabels } from './testShelf';

const total: ColumnRef = { table: 'orders', name: 'total' };

function item(def: BuilderDef, ref: ColumnRef = total): ColumnItem {
  const schema = shopSchema();
  const found = columnItem(def, schema, buildLabelIndex(shopLabels, schema), ref);
  if (!found) throw new Error('no such column');
  return found;
}

const menu = (def: BuilderDef, ref?: ColumnRef, onEdit?: () => void) =>
  renderToStaticMarkup(inBuilder(def, <ColumnActionList item={item(def, ref)} onChoose={() => undefined} onEdit={onEdit} onLabels={() => undefined} />));

test('the menu names every action with the column, ends with its labels, and starts focus on the first', () => {
  const html = menu(bareDef());
  const words = [t('builder.fn.sum'), t('builder.fn.avg'), t('builder.fn.max'), t('builder.fn.min'), t('builder.fn.distinct'), t('shelf.split'), t('shelf.filter'), t('shelf.sort')];
  for (const word of words) expect(html).toContain(`${word} <bdi>Order amount</bdi>`);
  expect(html).toContain(t('builder.column_edit'));
  expect(html.match(/role="menuitem"/g)).toHaveLength(words.length + 1);
  expect(html.match(/data-first/g)).toHaveLength(1);
  expect(html).not.toContain(t('shelf.edit_computed'));
});

test('a choice the question already has is marked and opens its editor instead of adding a twin', () => {
  const def = { ...bareDef(), measures: [{ fn: 'sum' as const, column: total, as: 'sum_total' }] };
  expect(menu(def)).toContain(t('shelf.used'));
  const { column } = item(def);
  expect(chosenEditor(def, column, { zone: 'measure', fn: 'sum' })).toMatchObject({ kind: 'measure', index: 0 });
  expect(chosenEditor(def, column, { zone: 'measure', fn: 'avg' })).toBeNull();
  expect(chosenEditor(def, column, { zone: 'condition' })).toBeNull();
});

test('a computed column can also be edited', () => {
  expect(menu(contractDef(), { computed: 'net' }, () => undefined)).toContain(t('shelf.edit_computed'));
});

test('a column that left the database has no menu', () => {
  expect(columnItem(bareDef(), shopSchema(), new Map(), { table: 'orders', name: 'channel' })).toBeNull();
});
