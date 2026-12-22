import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Layout, Schema } from '../../api/types';
import { t } from '../../i18n';
import { SETTINGS_KEY } from '../dashboards/useBoardLayout';
import { emptyDef } from './defOps';
import { buildLabelIndex } from './labels';
import { startRows, TableStart } from './TableStart';
import { shopSchema } from './testSchema';
import { inBuilder, shopLabels } from './testShelf';

function start(shape: Layout = 'seamed', onSql?: () => void, schema: Schema = shopSchema()): string {
  const client = new QueryClient();
  client.setQueryData(SETTINGS_KEY, { board_layout: shape });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      {inBuilder(emptyDef(), <TableStart onSql={onSql} head={<b>database</b>} />, {}, schema)}
    </QueryClientProvider>,
  );
}

test('the page lists each table with its columns and rows, then the other ways to start', () => {
  const html = start('seamed', () => undefined);
  expect(html).toContain(t('shelf.start_title'));
  expect(html).toContain('<b>database</b>');
  expect(html).toContain('Shop orders');
  expect(html).toContain('<bdi>Order amount</bdi>');
  expect(html).toContain('90,000');
  expect(html).toContain(t('builder.view'));
  expect(html).toContain(t('builder.starters'));
  expect(html).toContain(t('builder.saved_from'));
  expect(html).toContain(t('builder.write_sql'));
  expect(start()).not.toContain(t('builder.write_sql'));
});

test('rows share seams or stand 12px apart, as the organization chose', () => {
  expect(start('seamed')).toContain('divide-y');
  expect(start('seamed')).not.toContain('gap-3 rounded');
  const spaced = start('spaced');
  expect(spaced).toContain('data-shape="spaced"');
  expect(spaced).toContain('flex flex-col gap-3');
  expect(spaced).toContain('rounded-sheet');
  expect(spaced).not.toContain('divide-y');
});

test('named tables come first, then larger ones, and a column name finds its table', () => {
  const schema = shopSchema();
  const labels = buildLabelIndex(shopLabels, schema);
  const names = (text: string) => startRows(schema.tables, labels, text).map((row) => row.table.name);
  expect(names('')).toEqual(['orders', 'customers', 'order_items', 'coupons', 'daily_sales']);
  expect(names('Home city')).toEqual(['customers']);
  expect(names('qty')).toEqual(['order_items']);
  expect(names('zzz')).toEqual([]);
  const orders = startRows(schema.tables, labels, 'created_at')[0];
  expect(orders?.columns).toHaveLength(6);
  expect(orders?.columns[0]).toBe('created_at');
  expect(orders?.more).toBe(1);
});

test('a database without tables says so', () => {
  expect(start('seamed', undefined, { tables: [] })).toContain(t('shelf.no_tables'));
});
