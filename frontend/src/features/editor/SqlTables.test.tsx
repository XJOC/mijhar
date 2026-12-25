import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { SchemaTable } from '../../api/types';
import { t } from '../../i18n';
import { schemaQueryKey, useSchema } from '../explorer/schema';
import { matchingTables, SqlTables } from './SqlTables';

const orders: SchemaTable = {
  name: 'orders', approx_rows: 12, relations: [],
  columns: [{ name: 'ShipDate', type: 'date', primary_key: false }],
};
const tables = [orders, { ...orders, name: 'stores', columns: [] }];

function Browser() {
  return <SqlTables query={useSchema(7)} />;
}

function render(data?: SchemaTable[]) {
  const client = new QueryClient();
  if (data) client.setQueryData(schemaQueryKey(7), { tables: data });
  return renderToStaticMarkup(<QueryClientProvider client={client}><Browser /></QueryClientProvider>);
}

test('SQL search finds the containing tables by column as well as by table name', () => {
  expect(matchingTables(tables, ' shipDATE ')).toEqual([orders]);
  expect(matchingTables(tables, 'ORD')).toEqual([orders]);
  expect(matchingTables(tables, 'x')).toEqual([]);
  expect(matchingTables(tables, ' ')).toEqual(tables);
});

test('the empty tables stand after the ones that hold rows', () => {
  const html = render([{ ...orders, name: 'a_log', approx_rows: 0 }, orders]);
  expect(html.indexOf('orders')).toBeLessThan(html.indexOf('a_log'));
});

test('the browser uses the current schema and mounts columns only on expansion', () => {
  const html = render(tables);
  expect(html).toContain('orders');
  expect(html).toContain('stores');
  expect(html).not.toContain('ShipDate');
  expect(html).toContain(t('editor.find_column'));
  expect(render([])).toContain(t('explorer.no_tables'));
  expect(render()).not.toContain(t('explorer.no_tables'));
});
