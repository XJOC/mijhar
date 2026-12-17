import { QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiGetFile } from '../../api/client';
import { queryClient } from '../../api/queryClient';
import { denyAccess } from '../../api/session';
import { ME_QUERY_KEY } from '../auth/useMe';
import { exportPath, exportTableCsv, tableCsvName } from './exportTable';
import { FIRST_PAGE, rowsQueryString } from './tableState';

describe('exportPath', () => {
  it('sends the page query string to export.csv', () => {
    const state = { ...FIRST_PAGE, sort: { column: 'id', dir: 'desc' as const }, filter: { column: 'city', value: 'جدة' } };
    const path = exportPath(3, 'طلبات', state);
    const [base, query] = path.split('?');
    expect(base).toBe('/projects/3/tables/%D8%B7%D9%84%D8%A8%D8%A7%D8%AA/export.csv');
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      page: '1',
      per_page: '50',
      sort_by: 'id',
      sort_dir: 'desc',
      filter_col: 'city',
      filter_val: 'جدة',
    });
  });
});

describe('tableCsvName', () => {
  it('names the file after the table', () => {
    expect(tableCsvName('طلبات_2024')).toBe('طلبات_2024.csv');
  });

  it('replaces characters file systems refuse', () => {
    expect(tableCsvName('a:b')).toBe('a-b.csv');
  });
});

const viewer = { id: 1, role: 'viewer', access_revision: 'r1' };

beforeEach(() => {
  queryClient.setQueryData(ME_QUERY_KEY, viewer);
});

afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
});

it('discards a table download when the local revision changes', async () => {
  const click = vi.fn();
  vi.stubGlobal('document', { createElement: () => ({ click, remove: vi.fn() }), body: { append: vi.fn() } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('id\n1')).mockResolvedValueOnce(Response.json(viewer)));
  const pending = exportTableCsv(3, 'orders', FIRST_PAGE);
  queryClient.setQueryData(ME_QUERY_KEY, { ...viewer, access_revision: 'r2' });
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(click).not.toHaveBeenCalled();
});

function startTransfer() {
  const page = new EventTarget();
  vi.stubGlobal('window', page);
  const fetcher = vi.fn<typeof fetch>((_, init) => new Promise<Response>((_, reject) => {
    const signal = init?.signal;
    if (!signal) {
      reject(new Error('Missing transport signal'));
      return;
    }
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  vi.stubGlobal('fetch', fetcher);
  const pending = exportTableCsv(3, 'orders', FIRST_PAGE);
  return { pending, page, fetcher, signal: fetcher.mock.calls[0]?.[1]?.signal };
}

it.each([
  { name: 'account switch', stop: () => queryClient.setQueryData(ME_QUERY_KEY, { ...viewer, id: 2 }) },
  { name: 'revision change', stop: () => queryClient.setQueryData(ME_QUERY_KEY, { ...viewer, access_revision: 'r2' }) },
  { name: 'access denial', stop: () => denyAccess(queryClient) },
  { name: 'logout', stop: () => queryClient.clear() },
  { name: 'page departure', stop: (page: EventTarget) => page.dispatchEvent(new Event('pagehide')) },
])('aborts the pending GET on $name', async ({ stop }) => {
  const { pending, page, fetcher, signal } = startTransfer();
  stop(page);
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(signal?.aborted).toBe(true);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('aborts when the table view stops observing its rows', async () => {
  const rows = new QueryObserver(queryClient, {
    queryKey: ['projects', 3, 'tables', 'orders', 'rows', rowsQueryString(FIRST_PAGE)],
    enabled: false,
  });
  const leave = rows.subscribe(() => undefined);
  const { pending, signal } = startTransfer();
  leave();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(signal?.aborted).toBe(true);
});

it('keeps the file and headers for callers without a signal', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('id\n1', { headers: { 'X-Row-Count': '1' } })));
  const { blob, headers } = await apiGetFile('/example.csv');
  expect(await blob.text()).toBe('id\n1');
  expect(headers.get('X-Row-Count')).toBe('1');
});

it('finishes an authorized download and stops listening for departure', async () => {
  const page = new EventTarget();
  vi.stubGlobal('window', page);
  const click = vi.fn();
  vi.stubGlobal('document', { createElement: () => ({ click, remove: vi.fn() }), body: { append: vi.fn() } });
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('id\n1', { headers: { 'X-Row-Count': '1' } }))
    .mockResolvedValueOnce(Response.json(viewer));
  vi.stubGlobal('fetch', fetcher);

  await expect(exportTableCsv(3, 'orders', FIRST_PAGE)).resolves.toEqual({ rowCount: 1, truncated: false });
  expect(click).toHaveBeenCalledOnce();
  page.dispatchEvent(new Event('pagehide'));
  expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
});
