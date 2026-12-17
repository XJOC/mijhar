import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import type { DashboardView, Me, QueryResult, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { widgetRunQuery } from '../../dashboards/useWidgetRun';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { saveBlob } from '../../dashboards/exportCsv';
import { downloadDashboardYaml } from '../../dashboards/exportYaml';
import { exportCardPdf, exportDashboardPdf } from './job';
import { renderPdf } from './render';
import { runCards } from './runCards';

const widget: Widget = {
  id: 7, dashboard_id: 1, tab_id: null, title: 'Total', chart_type: 'kpi', body: null,
  visual_config: { x: null, y: [], money: [] }, position: 0, width: 6, height: 1, col: null, row: null, project_id: 1,
};
const filters = { region: ['central'] };
const query = widgetRunQuery(widget.id, filters);
const previous: QueryResult = { columns: ['total'], rows: [[105]], truncated: false };
const latest: QueryResult = { ...previous, rows: [[123]] };

function board() {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 240_000, retry: false } } });
  client.setQueryData(query.queryKey, previous);
  return client;
}

async function exportCard(client: QueryClient) {
  const runs = await runCards(client, [widget], filters, new AbortController().signal, vi.fn());
  return runs.get(widget.id);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a failed refresh cannot put the previous success into a PDF, even inside staleTime', async () => {
  const client = board();
  const timeout = () => Response.json({ code: 'query_timeout' }, { status: 504 });
  const fetcher = vi.fn().mockResolvedValueOnce(timeout()).mockResolvedValueOnce(timeout()).mockResolvedValueOnce(Response.json(latest));
  vi.stubGlobal('fetch', fetcher);

  expect(await exportCard(client)).toMatchObject({ status: 'ok', result: previous });
  expect(fetcher).not.toHaveBeenCalled();
  await expect(client.fetchQuery({ ...query, staleTime: 0 })).rejects.toMatchObject({ status: 504 });
  expect(client.getQueryData(query.queryKey)).toEqual(previous);
  expect(await exportCard(client)).toEqual({ status: 'failed', cause: t('errors.query_timeout') });
  expect(await exportCard(client)).toMatchObject({ status: 'ok', result: latest });
  expect(fetcher).toHaveBeenCalledTimes(3);
});

test('an export waits for an ongoing refresh instead of reusing older rows', async () => {
  const client = board();
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json(latest));
  vi.stubGlobal('fetch', fetcher);
  const refresh = client.fetchQuery({ ...query, staleTime: 0 });
  const exported = exportCard(client);
  await refresh;
  expect(await exported).toMatchObject({ status: 'ok', result: latest });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

vi.mock('../../dashboards/exportCsv', async (original) => ({
  ...(await original<typeof import('../../dashboards/exportCsv')>()), saveBlob: vi.fn(),
}));
vi.mock('../../dashboards/charts/theme', () => ({ readLightLook: () => ({ theme: {} }) }));
vi.mock('./palette', () => ({ readPdfColors: () => ({}) }));
vi.mock('./chrome', () => ({ footerBand: () => '' }));
vi.mock('./document', () => ({ buildDocument: () => ({ pages: 1, html: '' }) }));
vi.mock('./cardDocument', () => ({ buildCardDocument: () => ({ pages: 1, html: '' }) }));
vi.mock('./render', () => ({ renderPdf: vi.fn(async () => new Uint8Array(1)) }));

const user: Me = { id: 1, role: 'admin', name: 'A', email: '', access_revision: 'one' };
const dashboard: DashboardView = {
  id: 1, title: 'Board', description: '', folder_id: 1, filters: [], tabs: [], widgets: [widget],
  can_build: true, lock: null, delete_lock: null, filters_locked: false,
};

function files() {
  vi.clearAllMocks();
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() } });
  const client = board();
  client.setQueryData(ME_QUERY_KEY, user);
  const current = { user, dashboard };
  const fetcher = vi.fn((url: string) => {
    if (url === '/api/v1/auth/me') return Promise.resolve(Response.json(current.user));
    if (url === '/api/v1/dashboards/1?peek=1') return Promise.resolve(Response.json(current.dashboard));
    throw new Error('Unexpected request');
  });
  vi.stubGlobal('fetch', fetcher);
  const request = { client, applied: filters, by: user.name, signal: new AbortController().signal };
  return {
    current, fetcher, client,
    card: () => exportCardPdf({ ...request, widget, filters: [] }),
    pdf: () => exportDashboardPdf({ ...request, dashboard, layout: 'seamed', openTabId: null, onProgress: vi.fn() }),
    yaml: () => downloadDashboardYaml(dashboard, client),
  };
}

test.each(['pdf', 'card', 'yaml'] as const)('%s checks before using a cached copy', async (kind) => {
  const f = files();
  f.current.user = { ...user, access_revision: 'two' };
  const read = vi.spyOn(f.client, 'getQueryState');
  await expect(f[kind]()).rejects.toThrow();
  expect(read).not.toHaveBeenCalledWith(query.queryKey);
  expect(renderPdf).not.toHaveBeenCalled();
  expect(saveBlob).not.toHaveBeenCalled();
});

test.each(['pdf', 'card', 'yaml'] as const)('%s rejects a missing placement', async (kind) => {
  const f = files();
  f.current.dashboard = { ...dashboard, widgets: [] };
  await expect(f[kind]()).rejects.toThrow();
  expect(renderPdf).not.toHaveBeenCalled();
  expect(saveBlob).not.toHaveBeenCalled();
});

test.each(['pdf', 'card', 'yaml'] as const)('%s downloads only after two fresh checks', async (kind) => {
  const f = files();
  await f[kind]();
  expect(f.fetcher.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/dashboards/1?peek=1', '/api/v1/auth/me',
    '/api/v1/dashboards/1?peek=1', '/api/v1/auth/me',
  ]);
  expect(saveBlob).toHaveBeenCalledTimes(1);
});

test.each(['pdf', 'card', 'yaml'] as const)('%s fails closed on the last request', async (kind) => {
  const f = files();
  f.fetcher.mockResolvedValueOnce(Response.json(dashboard)).mockResolvedValueOnce(Response.json(user))
    .mockResolvedValueOnce(Response.json(dashboard)).mockRejectedValueOnce(new Error('offline'));
  await expect(f[kind]()).rejects.toThrow();
  expect(f.fetcher).toHaveBeenCalledTimes(4);
  expect(saveBlob).not.toHaveBeenCalled();
});

test.each(['pdf', 'card'] as const)('%s drops rendered bytes after revocation', async (kind) => {
  const f = files();
  vi.mocked(renderPdf).mockImplementationOnce(async () => {
    f.current.user = { ...user, access_revision: 'two' };
    return new Uint8Array(1);
  });
  await expect(f[kind]()).rejects.toThrow();
  expect(renderPdf).toHaveBeenCalledOnce();
  expect(saveBlob).not.toHaveBeenCalled();
});

test('a denied run stops the export instead of producing a partial file', async () => {
  const client = board();
  client.removeQueries({ queryKey: query.queryKey });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ code: 'forbidden' }, { status: 403 })));
  await expect(exportCard(client)).rejects.toMatchObject({ status: 403 });
});

test('YAML rejects a changed revision at download even if the local cache changed too', async () => {
  const f = files();
  f.fetcher.mockResolvedValueOnce(Response.json(dashboard)).mockResolvedValueOnce(Response.json(user))
    .mockImplementationOnce(async () => {
      f.current.user = { ...user, access_revision: 'two' };
      f.client.setQueryData(ME_QUERY_KEY, f.current.user);
      return Response.json(dashboard);
    });
  await expect(f.yaml()).rejects.toThrow();
  expect(f.fetcher).toHaveBeenCalledTimes(4);
  expect(saveBlob).not.toHaveBeenCalled();
});

test('YAML refuses a viewer even when the dashboard remains editable', async () => {
  const f = files();
  f.current.user = { ...user, role: 'viewer' };
  f.client.setQueryData(ME_QUERY_KEY, f.current.user);
  await expect(f.yaml()).rejects.toThrow();
  expect(saveBlob).not.toHaveBeenCalled();
});

test('YAML stops when the dashboard is denied at delivery', async () => {
  const f = files();
  f.fetcher.mockResolvedValueOnce(Response.json(dashboard)).mockResolvedValueOnce(Response.json(user))
    .mockResolvedValueOnce(Response.json({ code: 'forbidden' }, { status: 403 }));
  await expect(f.yaml()).rejects.toMatchObject({ status: 403 });
  expect(saveBlob).not.toHaveBeenCalled();
});

test.each(['pdf', 'card'] as const)('%s rejects a late dashboard denial with cached rows', async (kind) => {
  const f = files();
  vi.mocked(renderPdf).mockImplementationOnce(async () => {
    f.fetcher.mockResolvedValueOnce(Response.json({ code: 'forbidden' }, { status: 403 }));
    return new Uint8Array(1);
  });
  await expect(f[kind]()).rejects.toMatchObject({ status: 403 });
  expect(renderPdf).toHaveBeenCalledOnce();
  expect(f.fetcher.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/dashboards/1?peek=1', '/api/v1/auth/me', '/api/v1/dashboards/1?peek=1',
  ]);
  expect(saveBlob).not.toHaveBeenCalled();
});

test.each(['pdf', 'card'] as const)('%s keeps the original revision when both session copies change', async (kind) => {
  const f = files();
  vi.mocked(renderPdf).mockImplementationOnce(async () => {
    f.current.user = { ...user, access_revision: 'two' };
    f.client.setQueryData(ME_QUERY_KEY, f.current.user);
    return new Uint8Array(1);
  });
  await expect(f[kind]()).rejects.toThrow();
  expect(renderPdf).toHaveBeenCalledOnce();
  expect(saveBlob).not.toHaveBeenCalled();
});
