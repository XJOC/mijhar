import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { ColumnActionList, chosenEditor } from './ColumnMenu';
import { buildLabelIndex } from './labels';
import { shelfSections, type ShelfItem } from './shelfModel';
import { bareDef, contractDef } from './testDefs';
import { shopSchema } from './testSchema';
import { inBuilder, shopLabels } from './testShelf';

function item(def = bareDef(), key = 'orders.total'): ShelfItem {
  const schema = shopSchema();
  const sections = shelfSections(def, schema, buildLabelIndex(shopLabels, schema), '');
  const found = [...sections.base, ...sections.related.flatMap((group) => group.items)].find((entry) => entry.key === key);
  if (!found) throw new Error(`no column ${key}`);
  return found;
}

test('the menu names every action with the column, and starts focus on the first', () => {
  const html = renderToStaticMarkup(inBuilder(bareDef(), <ColumnActionList item={item()} onChoose={() => undefined} />));
  const words = [t('builder.fn.sum'), t('builder.fn.avg'), t('builder.fn.max'), t('builder.fn.min'), t('builder.fn.distinct'), t('shelf.split'), t('shelf.filter'), t('shelf.sort')];
  for (const word of words) expect(html).toContain(`${word} <bdi>Order amount</bdi>`);
  expect(html.match(/role="menuitem"/g)).toHaveLength(words.length);
  expect(html.match(/data-first/g)).toHaveLength(1);
  expect(html).not.toContain(t('shelf.edit_computed'));
});

test('a choice the question already has is marked and opens its editor instead of adding a twin', () => {
  const def = bareDef();
  def.measures = [{ fn: 'sum', column: { table: 'orders', name: 'total' }, as: 'sum_total' }];
  const html = renderToStaticMarkup(inBuilder(def, <ColumnActionList item={item(def)} onChoose={() => undefined} />));
  expect(html).toContain(t('shelf.used'));
  const column = item(def).column;
  expect(chosenEditor(def, column, { zone: 'measure', fn: 'sum' })).toMatchObject({ kind: 'measure', index: 0 });
  expect(chosenEditor(def, column, { zone: 'measure', fn: 'avg' })).toBeNull();
  expect(chosenEditor(def, column, { zone: 'condition' })).toBeNull();
});

test('a computed column can also be edited', () => {
  const def = contractDef();
  const net: ShelfItem = { key: 'computed:net', column: { ref: { computed: 'net' }, join: null }, name: 'net', label: null, info: { kind: 'number', word: 'number', computed: true } };
  const html = renderToStaticMarkup(inBuilder(def, <ColumnActionList item={net} onChoose={() => undefined} onEdit={() => undefined} />));
  expect(html).toContain(t('shelf.edit_computed'));
});
