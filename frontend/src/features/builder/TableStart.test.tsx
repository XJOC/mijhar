import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { Layout, Schema } from '../../api/types';
import { t } from '../../i18n';
import { SETTINGS_KEY } from '../dashboards/useBoardLayout';
import { emptyDef } from './defOps';
import { buildLabelIndex } from './labels';
import { leadCount, startRows, TableStart } from './TableStart';
import { shopSchema } from './testSchema';
import { inBuilder, shopLabels } from './testShelf';

function start(shape: Layout = 'seamed', onSql?: () => void, schema: Schema = shopSchema()): string {
  const client = new QueryClient();
  client.setQueryData(SETTINGS_KEY, { board_layout: shape });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>{inBuilder(emptyDef(), <TableStart onSql={onSql} head={<b>database</b>} />, {}, schema)}</MemoryRouter>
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
  expect(html).toContain(t('shelf.saved'));
  expect(html).toContain(t('shelf.sql'));
  expect(start()).not.toContain(t('shelf.sql'));
});

test('rows share seams or stand 12px apart, as the organization chose', () => {
  expect(start('seamed')).toContain('border-b border-seam');
  expect(start('seamed')).not.toContain('gap-3 rounded');
  const spaced = start('spaced');
  expect(spaced).toContain('data-shape="spaced"');
  expect(spaced).toContain('flex flex-col gap-3');
  expect(spaced).toContain('rounded-sheet');
  expect(spaced).not.toContain('border-b border-seam');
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

const logs = (count: number): Schema => ({
  tables: Array.from({ length: count }, (_, index) => ({ name: `log_${String(index + 10)}`, approx_rows: 0, columns: [{ name: 'at', type: 'date', primary_key: false }], relations: [] })),
});

test('a long list of unnamed tables opens on eight with a named way to the rest', () => {
  const html = start('seamed', undefined, logs(12));
  expect(html.match(/>log_\d+</g)).toHaveLength(8);
  expect(html).toContain(t('shelf.all_tables').replace('{count}', '12'));
  expect(start('seamed', undefined, logs(8))).not.toContain(t('shelf.all_tables').replace('{count}', '8'));
});

test('empty tables nobody named wait behind the button, unless there is nothing else', () => {
  const mixed: Schema = { tables: [...logs(3).tables, { name: 'sales', approx_rows: 40, columns: [], relations: [] }, { name: 'monthly', approx_rows: null, columns: [], relations: [] }] };
  const rows = startRows(mixed.tables, new Map(), '');
  expect(rows.map((row) => row.table.name).slice(0, 2)).toEqual(['sales', 'monthly']);
  expect(leadCount(rows)).toBe(2);
  const html = start('seamed', undefined, mixed);
  expect(html).not.toContain('log_10');
  expect(html).toContain(t('shelf.all_tables').replace('{count}', '5'));
});

test('the tables come first, then the ready questions, then the other ways to start', () => {
  const html = start('seamed', () => undefined);
  const at = (text: string) => html.indexOf(text);
  expect(at('Shop customers')).toBeLessThan(at(t('builder.starters')));
  expect(at(t('builder.starters'))).toBeLessThan(at(t('shelf.sql')));
});
