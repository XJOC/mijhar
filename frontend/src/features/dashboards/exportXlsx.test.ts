import { afterEach, describe, expect, test, vi } from 'vitest';

import { queryClient } from '../../api/queryClient';
import { denyAccess } from '../../api/session';
import type { Widget } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { exportDashboardXlsx } from '../export/xlsx';
import { exportWidgetXlsx } from './exportXlsx';

const user = { id: 1, role: 'viewer', role_id: 2, access_revision: 'r1' };
const widget = { id: 4, title: 'Sales', chart_type: 'table' } as Widget;
const dashboard = { id: 3, title: 'Board', tabs: [], widgets: [widget] };

afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
});

function pendingBody() {
  queryClient.setQueryData(ME_QUERY_KEY, user);
  const link = { click: vi.fn(), remove: vi.fn(), download: '' };
  vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } });
  const response = new Response(null, { headers: {
    'X-Truncated': 'true', 'X-Row-Count': '12',
    'X-Export-Report': encodeURIComponent(JSON.stringify({ sheets: 2, failed: [], truncated: [] })),
  } });
  let finish!: (blob: Blob) => void;
  const body = new Promise<Blob>((resolve) => { finish = resolve; });
  const reading = new Promise<void>((resolve) => {
    vi.spyOn(response, 'blob').mockImplementation(() => {
      resolve();
      return body;
    });
  });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetcher);
  return { link, reading, fetcher, finish: () => finish(new Blob(['PK'])) };
}

describe.each([
  {
    name: 'Sales', summary: { truncated: true, rowCount: 12 },
    run: (signal: AbortSignal) => exportWidgetXlsx(widget, {}, signal),
  },
  {
    name: 'Board', summary: { sheets: 2, cards: 1, lost: [] },
    run: (signal: AbortSignal) => exportDashboardXlsx({ dashboard, applied: {}, openTabId: null, signal }),
  },
])('$name workbook', ({ name, run, summary }) => {
  test('checks the session after the body and saves once with the original headers', async () => {
    const { link, reading, fetcher, finish } = pendingBody();
    const pending = run(new AbortController().signal);
    await reading;
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockImplementationOnce(async () => {
      expect(link.click).not.toHaveBeenCalled();
      return Response.json(user);
    });
    finish();
    await expect(pending).resolves.toMatchObject(summary);
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/auth/me');
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.download).toBe(`${name}.xlsx`);
  });

  test.each([{ ...user, access_revision: 'r2' }, { ...user, id: 5 }])('drops the file and receipt on server change %o', async (fresh) => {
    const { link, reading, fetcher, finish } = pendingBody();
    const pending = run(new AbortController().signal);
    await reading;
    fetcher.mockResolvedValueOnce(Response.json(fresh));
    finish();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toEqual(fresh);
    expect(link.click).not.toHaveBeenCalled();
  });

  test.each(['switch back', 'denied'])('discards a late body after local access changes (%s)', async (change) => {
    const { link, reading, fetcher, finish } = pendingBody();
    const pending = run(new AbortController().signal);
    await reading;
    if (change === 'denied') {
      denyAccess(queryClient);
    } else {
      queryClient.setQueryData(ME_QUERY_KEY, { ...user, id: 2 });
      queryClient.setQueryData(ME_QUERY_KEY, user);
    }
    finish();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(link.click).not.toHaveBeenCalled();
  });
});
