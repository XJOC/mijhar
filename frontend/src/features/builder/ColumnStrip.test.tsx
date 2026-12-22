import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { ColumnStrip } from './ColumnStrip';
import { contractDef } from './testDefs';
import { inBuilder } from './testShelf';

test('the phone strip holds the columns of the question, the way to all of them, and the join warning', () => {
  const def = contractDef();
  def.joins.push({ table: 'order_items', kind: 'left', from: 'orders', column: 'id', ref_column: 'order_id' });
  const html = renderToStaticMarkup(inBuilder(def, <ColumnStrip onOpen={() => undefined} missing={[]} />));
  expect(html).toContain(t('shelf.all_columns'));
  expect(html).toContain('Order amount');
  expect(html).toContain('Home city');
  expect(html).toContain('data-used');
  expect(html).toContain(t('builder.join_repeat'));
  // A related table that is not joined waits in the sheet.
  expect(html).not.toContain('<bdi>code</bdi>');
});
