import { afterEach, expect, test, vi } from 'vitest';

import { fetchLabels, saveTableLabels, type BuilderDef } from './builder';

afterEach(() => vi.unstubAllGlobals());

function stubFetch(body: unknown) {
  const spy = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status: 200 })),
  );
  vi.stubGlobal('fetch', spy);
  return spy;
}

// The definition written in PROJECT_PLAN section 8, typed: a drift in the type fails typecheck.
const contractDef: BuilderDef = {
  version: 1,
  table: 'orders',
  joins: [{ table: 'customers', kind: 'left', from: 'orders', column: 'customer_id', ref_column: 'id' }],
  computed: [{ name: 'net', expr: '`orders`.`total` - `orders`.`discount`', type: 'number' }],
  conditions: [
    { column: { table: 'orders', name: 'status' }, op: 'is', values: ['completed'] },
    { column: { table: 'orders', name: 'created_at' }, op: 'last', unit: 'month', count: 12, current: true },
    { column: { table: 'customers', name: 'city' }, op: 'filter', filter: 'city' },
  ],
  measures: [
    { fn: 'sum', column: { computed: 'net' }, as: 'revenue' },
    { fn: 'count', as: 'orders_count' },
  ],
  breakdowns: [{ column: { table: 'orders', name: 'created_at' }, bucket: 'month', as: 'month' }],
  columns: [],
  sort: [{ by: { result: 'month' }, dir: 'asc' }],
  limit: null,
};

test('the labels of a project are read from its labels route', async () => {
  const labels = { tables: [{ name: 'orders', label: 'الطلبات', columns: [{ name: 'id', label: 'المعرّف' }] }] };
  const spy = stubFetch(labels);
  expect(await fetchLabels(7)).toEqual(labels);
  expect(spy.mock.calls[0]?.[0]).toBe('/api/v1/projects/7/labels');
});

test('saving a table replaces its labels through PUT with the table name encoded', async () => {
  const saved = { name: 'order items', label: null, columns: [] };
  const spy = stubFetch(saved);
  const result = await saveTableLabels(7, 'order items', { label: null, columns: [] });
  expect(result).toEqual(saved);
  const [url, init] = spy.mock.calls[0] ?? [];
  expect(url).toBe('/api/v1/admin/projects/7/labels/order%20items');
  expect(init?.method).toBe('PUT');
  expect(init?.body).toBe('{"label":null,"columns":[]}');
});

test('the contract example is a valid definition that survives JSON', () => {
  expect(JSON.parse(JSON.stringify(contractDef))).toEqual(contractDef);
});
