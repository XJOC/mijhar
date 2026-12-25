import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import { plural, t } from '../../../i18n';
import type { Choice, TableInput } from './api';
import { ColumnList, revealPhoneWarning } from './ColumnList';
import { FieldPicker } from './FieldPicker';
import { changeColumns, matching } from './fieldPicks';

vi.mock('./api', () => ({ readCatalog: vi.fn() }));

function table(name: string, names: string[]): Choice {
  return { name, columns: names.map((column) => ({ name: column, column_type: 'text' })) };
}

const orders = table('Orders', ['City', 'phone']);
const other = { name: 'Other', columns: ['id'] };
const catalog = [orders, table(other.name, other.columns)];
/** No name was written for anything. */
const bare = new Map();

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
    <ColumnList table={table('Orders', ['City', 'phone', 'future'])} names={bare} selected={current[1]?.columns ?? []} onPick={vi.fn()} />,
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
    <ColumnList table={source} names={bare} selected={selected} onPick={vi.fn()} />,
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
    <ColumnList table={table('Audio', ['microphone'])} names={bare} selected={[]} onPick={vi.fn()} />,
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

test('the current-columns button describes the phone risk immediately after search', () => {
  const source = table('branch_orders', ['city', 'mobile_phone']);
  const html = renderToStaticMarkup(<ColumnList table={source} names={bare} selected={[]} onPick={vi.fn()} />);
  const search = html.indexOf('type="search"');
  const warning = html.indexOf(t('fieldPicker.phone'));
  const current = html.indexOf(t('fieldPicker.current'));
  expect(search).toBeGreaterThan(-1);
  expect(warning).toBeGreaterThan(search);
  expect(current).toBeGreaterThan(warning);
  const description = html.slice(search, warning).match(/<p [^>]*id="([^"]+)"/)?.[1];
  expect(description).toBeTruthy();
  expect(html.slice(search, warning)).toContain('max-[320px]:scroll-mt-28');
  expect(html.slice(search, warning)).toContain('<bdi>mobile_phone</bdi>');
  expect(html.slice(warning, current)).toContain('aria-describedby="' + String(description) + '"');
  expect(html.slice(warning, current)).not.toContain(t('fieldPicker.scope'));
  expect(html).toContain(t('fieldPicker.scope'));
  expect(html).toContain('>' + t('fieldPicker.current') + '</button>');
});

test('keyboard focus reveals the warning below the header and keeps the action in view', () => {
  const note = { scrollIntoView: vi.fn() };
  const button = { matches: vi.fn().mockReturnValue(true), scrollIntoView: vi.fn() };
  revealPhoneWarning(button, note);
  expect(button.matches).toHaveBeenCalledWith(':focus-visible');
  expect(note.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  expect(button.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  expect(note.scrollIntoView).toHaveBeenCalledBefore(button.scrollIntoView);
  button.matches.mockReturnValue(false);
  revealPhoneWarning(button, note);
  expect(note.scrollIntoView).toHaveBeenCalledTimes(1);
});

test('a table and a column are known by the name an admin wrote, beside the one the permission keeps', () => {
  const written = (item: { name: string }) => (item.name === 'City' ? 'المدينة' : null);
  expect(matching(orders.columns, 'مدينه', written).map(({ name }) => name)).toEqual(['City']);
  expect(matching(orders.columns, 'city', written).map(({ name }) => name)).toEqual(['City']);
  const names = new Map([['Orders', { label: 'الطلبات', columns: new Map([['City', 'المدينة']]) }]]);
  const html = renderToStaticMarkup(<ColumnList table={orders} names={names} selected={[]} onPick={vi.fn()} />);
  expect(html).toContain('المدينة');
  expect(html).toContain('City');
});

test('the tables chosen from stand first with their columns, and the count says what is chosen in all', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(['fieldCatalog', 7], catalog);
  expect(render(client)).toContain(t('fieldPicker.nothing'));
  const html = render(client, [other]);
  expect(html.indexOf('Other')).toBeLessThan(html.indexOf('Orders'));
  expect(html).toContain('<bdi>id</bdi>');
  expect(html).toContain(plural('desk.columns', 1, '1'));
  client.clear();
});
