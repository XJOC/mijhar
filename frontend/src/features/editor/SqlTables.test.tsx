import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { ProjectLabels } from '../../api/builder';
import type { SchemaTable } from '../../api/types';
import { t } from '../../i18n';
import { buildLabelIndex } from '../builder/labels';
import { labelsQueryKey } from '../explorer/labelsQuery';
import { schemaQueryKey, useSchema } from '../explorer/schema';
import { matchingTables, SqlTables } from './SqlTables';

const orders: SchemaTable = {
  name: 'orders', approx_rows: 12, relations: [],
  columns: [{ name: 'ShipDate', type: 'date', primary_key: false }],
};
const tables = [orders, { ...orders, name: 'stores', columns: [] }];

function Browser() {
  return <SqlTables query={useSchema(7)} projectId={7} />;
}

const named: ProjectLabels = { tables: [{ name: 'stores', label: 'فروع الأحياء', columns: [] }, { name: 'orders', label: null, columns: [{ name: 'ShipDate', label: 'تاريخ الشحن' }] }] };

function render(data?: SchemaTable[], labels?: ProjectLabels) {
  const client = new QueryClient();
  if (data) client.setQueryData(schemaQueryKey(7), { tables: data });
  if (labels) client.setQueryData(labelsQueryKey(7), labels);
  return renderToStaticMarkup(<QueryClientProvider client={client}><Browser /></QueryClientProvider>);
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
