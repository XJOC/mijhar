import { afterEach, expect, test, vi } from 'vitest';

import type { DashboardView, Widget } from '../../api/types';
import { ApiError } from '../../api/client';
import { saveBlob } from '../dashboards/exportCsv';
import { exportDashboardXlsx } from './xlsx';

vi.mock('../dashboards/exportCsv', async (original) => ({ ...(await original<typeof import('../dashboards/exportCsv')>()), saveBlob: vi.fn() }));

const query = (id: number): Widget => ({ id, dashboard_id: 3, tab_id: null, title: `card ${String(id)}`, chart_type: 'table', position: id, width: 2, height: 2 }) as Widget;
const text = (id: number): Widget => ({ ...query(id), chart_type: 'text', body: 'notes' }) as Widget;
const DASHBOARD: Pick<DashboardView, 'id' | 'title' | 'tabs' | 'widgets'> = { id: 3, title: 'مبيعات: الشهر', tabs: [], widgets: [query(1), query(2), text(3)] };

function answer(headers: Record<string, string>, status = 200): Response {
  return new Response(status === 200 ? new Blob(['PK']) : JSON.stringify({ code: 'export_busy' }), { status, headers });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(saveBlob).mockClear();
});

test('the request carries the applied filters and the tab, and the file is saved under the dashboard title', async () => {
  const fetcher = vi.fn().mockResolvedValue(answer({}));
  vi.stubGlobal('fetch', fetcher);
  const outcome = await exportDashboardXlsx({ dashboard: DASHBOARD, applied: { city: ['الرياض'] }, openTabId: null, signal: new AbortController().signal });
  const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('/api/v1/dashboards/3/export.xlsx');
  expect(init.method).toBe('POST');
  expect(JSON.parse(init.body as string)).toEqual({ filters: { city: ['الرياض'] }, tab_id: null });
  expect(vi.mocked(saveBlob).mock.calls[0]?.[1]).toBe('مبيعات- الشهر.xlsx');
  // Without a report the file lost nothing the page can name: two query cards and the overview.
  expect(outcome).toMatchObject({ fileName: 'مبيعات- الشهر.xlsx', pages: 0, sheets: 3, cards: 2, tabs: 1, lost: [] });
});

test('the report header names what the file lacks', async () => {
  const report = { sheets: 2, failed: [{ id: 2, title: 'card 2', code: 'query_timeout' }], truncated: [{ id: 1, title: 'card 1', rows: 5000 }] };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer({ 'X-Export-Report': encodeURIComponent(JSON.stringify(report)) })));
  const outcome = await exportDashboardXlsx({ dashboard: DASHBOARD, applied: {}, openTabId: null, signal: new AbortController().signal });
  expect(outcome.sheets).toBe(2);
  expect(outcome.lost.map((card) => card.id)).toEqual([2, 1]);
});

test('a refusal is an error the strip words, and nothing is saved', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer({}, 429)));
  await expect(exportDashboardXlsx({ dashboard: DASHBOARD, applied: {}, openTabId: null, signal: new AbortController().signal })).rejects.toBeInstanceOf(ApiError);
  expect(saveBlob).not.toHaveBeenCalled();
});

test('cancelling before the file arrives saves nothing', async () => {
  const controller = new AbortController();
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => {
    controller.abort();
    return Promise.resolve(answer({}));
  }));
  await expect(exportDashboardXlsx({ dashboard: DASHBOARD, applied: {}, openTabId: null, signal: controller.signal })).rejects.toThrow();
  expect(saveBlob).not.toHaveBeenCalled();
});
