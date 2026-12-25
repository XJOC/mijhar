import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { ProjectLabels } from '../../api/builder';
import type { SchemaTable } from '../../api/types';
import { t } from '../../i18n';
import { buildLabelIndex } from '../builder/labels';
import { labelsQueryKey } from '../explorer/labelsQuery';
import { schemaQueryKey, useSchema } from '../explorer/schema';
import { matchingTables, openingTables, SqlTables } from './SqlTables';

const orders: SchemaTable = {
  name: 'orders', approx_rows: 12, relations: [],
  columns: [{ name: 'ShipDate', type: 'date', primary_key: false }],
};
const tables = [orders, { ...orders, name: 'stores', columns: [] }];

function Browser({ sql }: { sql: string }) {
  return <SqlTables query={useSchema(7)} projectId={7} sql={sql} />;
}

const named: ProjectLabels = { tables: [{ name: 'stores', label: 'فروع الأحياء', columns: [] }, { name: 'orders', label: null, columns: [{ name: 'ShipDate', label: 'تاريخ الشحن' }] }] };

function render(data?: SchemaTable[], labels?: ProjectLabels, sql = '') {
  const client = new QueryClient();
  if (data) client.setQueryData(schemaQueryKey(7), { tables: data });
  if (labels) client.setQueryData(labelsQueryKey(7), labels);
  return renderToStaticMarkup(<QueryClientProvider client={client}><Browser sql={sql} /></QueryClientProvider>);
}

test('SQL search finds the containing tables by column as well as by table name', () => {
  expect(matchingTables(tables, new Map(), ' shipDATE ')).toEqual([orders]);
  expect(matchingTables(tables, new Map(), 'ORD')).toEqual([orders]);
  expect(matchingTables(tables, new Map(), 'x')).toEqual([]);
  expect(matchingTables(tables, new Map(), ' ')).toEqual(tables);
});

test('the name a table or a column goes by finds it too, and stands beside the exact one, the named tables first', () => {
  const labels = buildLabelIndex(named, { tables });
  expect(matchingTables(tables, labels, 'الاحياء').map((table) => table.name)).toEqual(['stores']);
  expect(matchingTables(tables, labels, 'شحن').map((table) => table.name)).toEqual(['orders']);
  const html = render(tables, named);
  expect(html).toContain('فروع الأحياء');
  expect(html.indexOf('>stores<')).toBeLessThan(html.indexOf('>orders<'));
  expect(render(tables).indexOf('>orders<')).toBeLessThan(render(tables).indexOf('>stores<'));
});

test('empty tables nobody named wait behind a named way to the rest', () => {
  const html = render([{ ...orders, name: 'a_log', approx_rows: 0 }, orders]);
  expect(html).not.toContain('a_log');
  expect(html).toContain(t('shelf.all_tables').replace('{count}', '2'));
  expect(render(tables)).not.toContain(t('shelf.all_tables').replace('{count}', '2'));
});

test('the tables the SQL reads come first, whatever they hold, and the larger ones after them', () => {
  const table = (name: string, approx_rows: number): SchemaTable => ({ name, approx_rows, columns: [], relations: [] });
  const all = [table('a_log', 0), table('order items', 3), table('orders', 12), table('visits', 90)];
  const names = (sql: string) => {
    const { ordered, first } = openingTables(all, new Map(), sql);
    return ordered.slice(0, first).map((one) => one.name);
  };
  expect(names('')).toEqual(['visits', 'orders', 'order items']);
  expect(names('SELECT 1 FROM A_LOG')).toEqual(['a_log', 'visits', 'orders', 'order items']);
  expect(names('SELECT 1 FROM `order items` JOIN orders_old')).toEqual(['order items', 'visits', 'orders']);
});

test('the first table opens with the list, and the others keep their columns until they are pressed', () => {
  const html = render([...tables, { ...orders, name: 'visits', columns: [{ name: 'SeenAt', type: 'date', primary_key: false }] }], undefined, 'SELECT 1 FROM visits');
  expect(html).toContain('stores');
  expect(html).toContain('SeenAt');
  expect(html).not.toContain('ShipDate');
  expect(html).toContain(t('editor.find_column'));
  expect(render([])).toContain(t('explorer.no_tables'));
  expect(render()).not.toContain(t('explorer.no_tables'));
});
