import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import type { QueryResult, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { widgetRunQuery } from '../../dashboards/useWidgetRun';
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
