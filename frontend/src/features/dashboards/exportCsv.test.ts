import { afterEach, describe, expect, it, vi } from 'vitest';

import { queryClient } from '../../api/queryClient';
import { ME_QUERY_KEY } from '../auth/useMe';
import { csvFileName, exportRowsCsv, exportWidgetCsv, readExportHeaders } from './exportCsv';

describe('csvFileName', () => {
  it('keeps an Arabic title as it is', () => {
    expect(csvFileName('المبيعات حسب المدينة', 3)).toBe('المبيعات حسب المدينة.csv');
  });

  it('replaces characters file systems refuse', () => {
    expect(csvFileName('a/b\\c:d*e?"f<g>h|i\tj', 3)).toBe('a-b-c-d-e--f-g-h-i-j.csv');
  });

  it('falls back to the widget id when nothing is left', () => {
    expect(csvFileName('   ', 7)).toBe('widget-7.csv');
  });
});

describe('readExportHeaders', () => {
  it('reads a cut export', () => {
    const headers = new Headers({ 'X-Truncated': 'true', 'X-Row-Count': '5000' });
    expect(readExportHeaders(headers)).toEqual({ truncated: true, rowCount: 5000 });
  });

  it('reads a whole export, where X-Truncated is absent', () => {
    expect(readExportHeaders(new Headers({ 'X-Row-Count': '12' }))).toEqual({ truncated: false, rowCount: 12 });
  });

  it('gives no count for a missing or broken header', () => {
    expect(readExportHeaders(new Headers()).rowCount).toBeNull();
    expect(readExportHeaders(new Headers({ 'X-Row-Count': 'x' })).rowCount).toBeNull();
    expect(readExportHeaders(new Headers({ 'X-Row-Count': '-1' })).rowCount).toBeNull();
  });
});

const user = { id: 1, role: 'viewer', role_id: 2, access_revision: 'r1' };
const card = { id: 3, title: 'Sales' };
const by = { column: 'city', value: 'A' };

afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
});

function prepare() {
  queryClient.setQueryData(ME_QUERY_KEY, user);
  const click = vi.fn();
  const link = { click, remove: vi.fn() };
  vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('city\nA', { headers: { 'X-Row-Count': '1' } }));
  vi.stubGlobal('fetch', fetcher);
  return { click, fetcher, controller: new AbortController() };
}

describe.each([
  { name: 'widget', run: (signal: AbortSignal) => exportWidgetCsv(card, {}, signal) },
  { name: 'rows', run: (signal: AbortSignal) => exportRowsCsv(card, {}, { by }, signal) },
])('$name CSV', ({ run }) => {
  it('aborts the request and discards a late blob even when fetch ignores cancellation', async () => {
    const { click, fetcher, controller } = prepare();
    const pending = run(controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(click).not.toHaveBeenCalled();
  });

  it('rejects an account switch even if the original user returns', async () => {
    const { click, controller } = prepare();
    const pending = run(controller.signal);
    queryClient.setQueryData(ME_QUERY_KEY, { ...user, id: 2 });
    queryClient.setQueryData(ME_QUERY_KEY, user);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(click).not.toHaveBeenCalled();
  });

  it('checks cancellation again after the final session request', async () => {
    const { click, fetcher, controller } = prepare();
    fetcher.mockImplementationOnce(async () => {
      controller.abort();
      return Response.json(user);
    });
    await expect(run(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(click).not.toHaveBeenCalled();
  });

  it('rejects a new server revision before saving', async () => {
    const { click, fetcher, controller } = prepare();
    fetcher.mockResolvedValueOnce(Response.json({ ...user, access_revision: 'r2' }));
    await expect(run(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(click).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(ME_QUERY_KEY)).toMatchObject({ access_revision: 'r2' });
  });

  it('saves once with unchanged access and preserves the summary', async () => {
    const { click, fetcher, controller } = prepare();
    fetcher.mockResolvedValueOnce(Response.json(user));
    await expect(run(controller.signal)).resolves.toEqual({ truncated: false, rowCount: 1 });
    expect(fetcher.mock.calls[1]?.[0]).toBe('/api/v1/auth/me');
    expect(click).toHaveBeenCalledOnce();
  });
});

it('does not overwrite a replacement account with a late session response', async () => {
  const { click, fetcher, controller } = prepare();
  const next = { ...user, id: 2 };
  fetcher.mockImplementationOnce(async () => {
    queryClient.setQueryData(ME_QUERY_KEY, next);
    return Response.json({ ...user, access_revision: 'r2' });
  });
  await expect(exportRowsCsv(card, {}, { by }, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(queryClient.getQueryData(ME_QUERY_KEY)).toEqual(next);
  expect(click).not.toHaveBeenCalled();
});

it('discards a late response after logout', async () => {
  const { click, controller } = prepare();
  const pending = exportWidgetCsv(card, {}, controller.signal);
  queryClient.clear();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(click).not.toHaveBeenCalled();
});
