import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import type { Choice, TableInput } from './api';
import { ColumnList } from './ColumnList';
import { FieldPicker } from './FieldPicker';
import { changeColumns, matching } from './fieldPicks';

vi.mock('./api', () => ({ readCatalog: vi.fn() }));

function table(name: string, names: string[]): Choice {
  return { name, columns: names.map((column) => ({ name: column, column_type: 'text' })) };
}

const orders = table('Orders', ['City', 'phone']);
const other = { name: 'Other', columns: ['id'] };
const catalog = [orders, table(other.name, other.columns)];

test('search preserves physical names and current columns never expand on refresh', () => {
  const names = matching(orders.columns, ' ciT ').map((column) => column.name);
  expect(names).toEqual(['City']);
  const value = [other, { name: orders.name, columns: names }];
  const current = changeColumns(catalog, value, orders.name, orders.columns.map((column) => column.name));
  expect(current).toEqual([other, { name: orders.name, columns: ['City', 'phone'] }]);
  expect(value[1]?.columns).toEqual(['City']);
  expect(changeColumns(catalog, value, orders.name, [])).toEqual([other]);
  if (typeof current === 'string') throw new Error(current);
  const html = renderToStaticMarkup(
    <ColumnList table={table('Orders', ['City', 'phone', 'future'])} selected={current[1]?.columns ?? []} onPick={vi.fn()} />,
  );
  expect(html.match(/checked=""/g)).toHaveLength(2);
  expect(html).toContain('future');
  expect(html).toContain('min-h-11');
  expect(html).toContain('wrap-anywhere');
});

test('rejects stale selections and never silently drops or substitutes names', () => {
  expect(changeColumns(catalog, [other], 'Orders', ['city'])).toBe('fieldPicker.changed');
  expect(changeColumns([orders], [other], 'Orders', ['City'])).toBe('fieldPicker.changed');
});

test('enforces limits across tables including stored UTF-8 types', () => {
  const names = Array.from({ length: 512 }, (_, i) => String(i));
  const big = table('Big', names);
  expect(changeColumns([big], [], big.name, names)).toEqual([{ name: big.name, columns: names }]);
  expect(changeColumns([...catalog, big], [other], big.name, names)).toBe('fieldPicker.limit');
  const tables = names.slice(0, 65).map((name) => table(name, ['id']));
  const picks = tables.slice(0, 64).map(({ name }) => ({ name, columns: ['id'] }));
  expect(changeColumns(tables, picks, '64', ['id'])).toBe('fieldPicker.limit');
  for (const column of big.columns) column.column_type = 'ع'.repeat(60);
  expect(changeColumns([big], [], big.name, names)).toBe('fieldPicker.limit');
});

function render(client: QueryClient, value: TableInput[] = []) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <FieldPicker projectId={7} value={value} onChange={vi.fn()} />
    </QueryClientProvider>,
  );
}

test('isolates projects, shows loading, retry, empty and a bounded table step', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false, staleTime: Infinity } } });
  const queryKey = ['fieldCatalog', 7];
  client.setQueryData(['fieldCatalog', 8], catalog);
  expect(render(client)).toContain('aria-busy="true"');
  await client.prefetchQuery({ queryKey, queryFn: () => Promise.reject(new Error('internal')), retry: false });
  expect(render(client)).toContain(t('action.retry'));
  expect(render(client)).not.toContain('internal');
  client.setQueryData(queryKey, []);
  expect(render(client)).toContain(t('fieldPicker.empty'));
  const long = 'اسم'.repeat(20);
  client.setQueryData(queryKey, [table(long, ['privateColumn']), ...Array.from({ length: 100 }, (_, i) => table(String(i), ['id']))]);
  const html = render(client);
  expect(html).toContain(long);
  expect(html).toContain(t('fieldPicker.next'));
  expect(html).not.toContain('privateColumn');
  expect(html.match(/<button/g)?.length).toBeLessThan(30);
  expect(render(client, [other])).toContain(t('fieldPicker.changed'));
  client.clear();
});

test.each(['phone', 'Customer_MOBILE_No', 'رقم_الجوال', 'هاتف_العميل'])('warns before and after selecting %s', (name) => {
  const source = table('Orders', ['City', name]);
  const renderList = (selected: string[]) => renderToStaticMarkup(
    <ColumnList table={source} selected={selected} onPick={vi.fn()} />,
  );
  const before = renderList(['City']);
  expect(before).toContain(t('fieldPicker.phone'));
  expect(before.indexOf(t('fieldPicker.current'))).toBeGreaterThan(before.indexOf(t('fieldPicker.phone')));
  expect(before).not.toContain('text</');
  const after = renderList(['City', name]);
  expect(after).toContain(t('fieldPicker.included'));
  expect(after).not.toContain(t('fieldPicker.phone'));
  expect(renderList([])).toContain(t('fieldPicker.phone'));
});

test('does not warn for an unrelated partial match', () => {
  const html = renderToStaticMarkup(
    <ColumnList table={table('Audio', ['microphone'])} selected={[]} onPick={vi.fn()} />,
  );
  expect(html).not.toContain(t('fieldPicker.phone'));
});

test('keeps selections in other tables on removal and rejects duplicate input', () => {
  const both = [other, { name: orders.name, columns: ['City', 'phone'] }];
  expect(changeColumns(catalog, both, orders.name, ['City'])).toEqual([other, { name: orders.name, columns: ['City'] }]);
  expect(changeColumns(catalog, both, orders.name, [])).toEqual([other]);
  expect(changeColumns(catalog, both, orders.name, ['City', 'City'])).toBe('fieldPicker.changed');
  expect(matching(catalog, 'absent')).toEqual([]);
});
