import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { DashboardView, Widget } from '../../api/types';
import { ApiError } from '../../api/client';
import { queryClient } from '../../api/queryClient';
import { ME_QUERY_KEY } from '../auth/useMe';
import { exportDashboardXlsx } from './xlsx';

const user = { id: 1, role: 'viewer', role_id: 2, access_revision: 'r1' };
const link = { click: vi.fn(), remove: vi.fn(), download: '' };

beforeEach(() => {
  queryClient.setQueryData(ME_QUERY_KEY, user);
  vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } });
});

const query = (id: number): Widget => ({ id, dashboard_id: 3, tab_id: null, title: `card ${String(id)}`, chart_type: 'table', position: id, width: 2, height: 2 }) as Widget;
const text = (id: number): Widget => ({ ...query(id), chart_type: 'text', body: 'notes' }) as Widget;
const DASHBOARD: Pick<DashboardView, 'id' | 'title' | 'tabs' | 'widgets'> = { id: 3, title: 'مبيعات: الشهر', tabs: [], widgets: [query(1), query(2), text(3)] };

function answer(headers: Record<string, string>, status = 200): Response {
  return new Response(status === 200 ? new Blob(['PK']) : JSON.stringify({ code: 'export_busy' }), { status, headers });
}

afterEach(() => {
  vi.unstubAllGlobals();
  queryClient.clear();
  link.click.mockClear();
});

test('the request carries the applied filters and the tab, and the file is saved under the dashboard title', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(answer({})).mockResolvedValueOnce(Response.json(user));
  vi.stubGlobal('fetch', fetcher);
  const outcome = await exportDashboardXlsx({ dashboard: DASHBOARD, applied: { city: ['الرياض'] }, openTabId: null, signal: new AbortController().signal });
  const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('/api/v1/dashboards/3/export.xlsx');
  expect(init.method).toBe('POST');
  expect(JSON.parse(init.body as string)).toEqual({ filters: { city: ['الرياض'] }, tab_id: null });
  expect(link.click).toHaveBeenCalledTimes(1);
  expect(link.download).toBe('مبيعات- الشهر.xlsx');
  // Without a report the file lost nothing the page can name: two query cards and the overview.
  expect(outcome).toMatchObject({ fileName: 'مبيعات- الشهر.xlsx', pages: 0, sheets: 3, cards: 2, tabs: 1, lost: [] });
});

test('the report header names what the file lacks', async () => {
  const report = { sheets: 2, failed: [{ id: 2, title: 'card 2', code: 'query_timeout' }], truncated: [{ id: 1, title: 'card 1', rows: 5000 }] };
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValueOnce(answer({ 'X-Export-Report': encodeURIComponent(JSON.stringify(report)) })).mockResolvedValueOnce(Response.json(user)));
  const outcome = await exportDashboardXlsx({ dashboard: DASHBOARD, applied: {}, openTabId: null, signal: new AbortController().signal });
  expect(outcome.sheets).toBe(2);
  expect(outcome.lost.map((card) => card.id)).toEqual([2, 1]);
});

test('a refusal is an error the strip words, and nothing is saved', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer({}, 429)));
  await expect(exportDashboardXlsx({ dashboard: DASHBOARD, applied: {}, openTabId: null, signal: new AbortController().signal })).rejects.toBeInstanceOf(ApiError);
  expect(link.click).not.toHaveBeenCalled();
});

test('cancelling before the file arrives saves nothing', async () => {
  const controller = new AbortController();
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => {
    controller.abort();
    return Promise.resolve(answer({}));
  }));
  await expect(exportDashboardXlsx({ dashboard: DASHBOARD, applied: {}, openTabId: null, signal: controller.signal })).rejects.toThrow();
  expect(link.click).not.toHaveBeenCalled();
});
