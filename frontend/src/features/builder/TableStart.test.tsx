import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { Layout, Schema } from '../../api/types';
import { t } from '../../i18n';
import { SETTINGS_KEY } from '../dashboards/useBoardLayout';
import { emptyDef } from './defOps';
import { buildLabelIndex } from './labels';
import { leadCount } from './leadTables';
import { startRows, TableStart } from './TableStart';
import { shopSchema } from './testSchema';
import { inBuilder, schemaQuery, shopLabels } from './testShelf';

function start(shape: Layout = 'seamed', onSql?: () => void, schema: Schema = shopSchema(), state: 'ready' | 'loading' | 'failed' = 'ready'): string {
  const client = new QueryClient();
  client.setQueryData(SETTINGS_KEY, { board_layout: shape });
  const page = <TableStart query={schemaQuery(state, schema)} head={<i>way back</i>} onSql={onSql} database={<b>database</b>} />;
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>{inBuilder(emptyDef(), page, {}, schema)}</MemoryRouter>
    </QueryClientProvider>,
  );
}

test('the page lists each table with its columns and rows, then the other ways to start', () => {
  const html = start('seamed', () => undefined);
  expect(html).toContain(t('shelf.start_title'));
  expect(html).toContain('Shop orders');
  expect(html).toContain('<bdi>Order amount</bdi>');
  expect(html).toContain('90,000');
  expect(html).toContain(t('builder.view'));
  expect(html).toContain(t('builder.starters'));
  expect(html).toContain(t('shelf.saved'));
  expect(html).toContain(t('shelf.sql'));
  expect(start()).not.toContain(t('shelf.sql'));
});

test('the way back and the choice of database stand through every state', () => {
  for (const state of ['ready', 'loading', 'failed'] as const) {
    const html = start('seamed', undefined, shopSchema(), state);
    for (const kept of [t('shelf.start_title'), '<i>way back</i>', '<b>database</b>']) expect(html.split(kept)).toHaveLength(2);
    expect(html.includes('Shop orders')).toBe(state === 'ready');
    expect(html.includes('aria-busy="true"')).toBe(state === 'loading');
    expect(html.includes(t('action.retry'))).toBe(state === 'failed');
  }
});

test('the tables are one list: hairlines on the sheet, or one card on the ground, as the organization chose', () => {
  const list = (html: string) => new RegExp(`aria-label="${t('builder.pick_table')}" class="([^"]*)"`).exec(html)?.[1] ?? '';
  for (const shape of ['seamed', 'spaced'] as const) expect(list(start(shape))).toContain('divide-y divide-seam');
  expect(list(start('seamed'))).not.toContain('bg-panel');
  expect(list(start('spaced'))).toContain('rounded-sheet bg-panel');
});

test('named tables come first, then larger ones, and a column name finds its table', () => {
  const schema = shopSchema();
  const labels = buildLabelIndex(shopLabels, schema);
  const names = (text: string) => startRows(schema.tables, labels, text).map((row) => row.table.name);
  expect(names('')).toEqual(['orders', 'customers', 'order_items', 'coupons', 'daily_sales']);
  expect(names('Home city')).toEqual(['customers']);
  expect(names('qty')).toEqual(['order_items']);
  expect(names('zzz')).toEqual([]);
  // A column found by its own name alone is shown by it, before the others.
  const orders = startRows(schema.tables, labels, 'created_at')[0];
  expect(orders?.columns[0]).toBe('created_at');
  expect(orders?.columns).toHaveLength(schema.tables.find((table) => table.name === 'orders')?.columns.length ?? 0);
  // With nothing typed, those somebody named come first: they say what the table holds.
  expect(startRows(schema.tables, labels, '')[0]?.columns).toEqual(['Order amount', 'id', 'customer_id', 'coupon_id', 'status', 'weight', 'created_at']);
});

test('a table found by its own name alone says it beside the one it goes by', () => {
  const schema = shopSchema();
  const labels = buildLabelIndex({ tables: [{ name: 'orders', label: 'Sales', columns: [] }] }, schema);
  const raw = (text: string) => startRows(schema.tables, labels, text).find((row) => row.table.name === 'orders')?.raw;
  expect(raw('')).toBe(false);
  expect(raw('sales')).toBe(false);
  expect(raw('orders')).toBe(true);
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
