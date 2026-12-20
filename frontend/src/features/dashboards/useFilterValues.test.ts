import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { filterValuesKey, filterValuesOptions, LinkedListTruncatedError } from './useFilterValues';
import { VALUE_LIST_LIMIT } from './valueList';

const board = { kind: 'dashboards', id: 42 } as const;
const region = { scope: 'A' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function linkedReply(values: string[], ttl = 60_000): Response {
  const response = reply(200, { columns: ['key'], rows: values.map((key) => [key]), truncated: false });
  response.headers.set('x-mijhar-ttl-ms', String(ttl));
  return response;
}

/**
 * The panel is loaded when a viewer first opens the filter, so a fast reply
 * can land before any code that reads `isError` has run. The chip reads only
 * `data`; React Query tells a reader only about the properties it has read,
 * so the failure would never reach the panel unless the options ask for it.
 */
async function updatesSeenByADataReader(status: number, body: unknown): Promise<number> {
  vi.stubGlobal('fetch', () => Promise.resolve(reply(status, body)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new QueryObserver(client, filterValuesOptions({ kind: 'dashboards', id: 7 }, 'city', true));
  const result = observer.trackResult(observer.getCurrentResult());
  expect(result.data).toBeUndefined();
  let updates = 0;
  const unsubscribe = observer.subscribe(() => {
    updates += 1;
  });
  await vi.waitFor(() => {
    expect(observer.getCurrentResult().fetchStatus).toBe('idle');
  });
  unsubscribe();
  return updates;
}

describe('filterValuesOptions', () => {
  it('reaches a reader of the data when the list fails', async () => {
    expect(await updatesSeenByADataReader(422, { code: 'template_undefined_variable' })).toBeGreaterThan(0);
  });

  it('reaches a reader of the data when the list arrives', async () => {
    expect(await updatesSeenByADataReader(200, { columns: ['v'], rows: [['a']], truncated: false })).toBeGreaterThan(0);
  });
});

describe('linked value requests', () => {
  it('sends just the exact encoded parent key, and only for the child', async () => {
    const calls: string[] = [];
    const parent = 'غرب &+/?#= %';
    vi.stubGlobal('fetch', (url: string) => {
      calls.push(url);
      return Promise.resolve(linkedReply([parent]));
    });
    const client = new QueryClient();
    await client.fetchQuery(filterValuesOptions(board, 'region', true, region));
    const child = { ...region, parent, parentUpdatedAt: Date.now() };
    await client.fetchQuery(filterValuesOptions(board, 'city/id', true, child));
    expect(calls[0]).toBe('/api/v1/dashboards/42/filters/region/values');
    const [path, search] = calls[1]?.split('?') ?? [];
    expect(path).toBe('/api/v1/dashboards/42/filters/city%2Fid/values');
    expect([...new URLSearchParams(search)]).toEqual([['parent', parent]]);
    expect(filterValuesOptions(board, 'city', false, child).enabled).toBe(false);
  });

  it('never asks for cities without a verified region, even on manual retry', async () => {
    const fetch = vi.fn(() => Promise.resolve(reply(200, { columns: ['city'], rows: [], truncated: false })));
    vi.stubGlobal('fetch', fetch);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    for (const parent of [null, '', '   ']) {
      const options = filterValuesOptions(board, 'city', true, { ...region, parent, parentUpdatedAt: Date.now() });
      expect(options.enabled).toBe(false);
      const observer = new QueryObserver(client, options);
      await observer.refetch();
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses a linked request without a dashboard and a scope', async () => {
    const fetch = vi.fn(() => Promise.resolve(linkedReply(['east'])));
    vi.stubGlobal('fetch', fetch);
    const client = new QueryClient();
    const unscoped = filterValuesOptions(board, 'region', true, { scope: ' ' });
    const question = filterValuesOptions({ kind: 'questions', id: 42 }, 'region', true, region);
    for (const options of [unscoped, question]) {
      expect(options.enabled).toBe(false);
      await expect(client.fetchQuery(options)).rejects.toBeInstanceOf(Error);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('isolates both lists by scope and the child by parent value and generation', () => {
    const east = { ...region, parent: 'east', parentUpdatedAt: Date.now() };
    const key = filterValuesKey(board, 'city', east);
    expect(key.slice(0, 2)).toEqual(['dashboards', 42]);
    expect(key).not.toEqual(filterValuesKey(board, 'city'));
    expect(key).not.toEqual(filterValuesKey(board, 'city', { ...east, scope: 'B' }));
    expect(key).not.toEqual(filterValuesKey(board, 'city', { ...east, parent: 'west' }));
    expect(key).not.toEqual(filterValuesKey(board, 'city', { ...east, parentUpdatedAt: east.parentUpdatedAt + 1 }));
    expect(filterValuesKey(board, 'region', region)).not.toEqual(filterValuesKey(board, 'region', { scope: 'B' }));
    expect(filterValuesKey(board, 'region', region)).not.toEqual(filterValuesKey(board, 'region'));
  });
});

describe('linked membership evidence', () => {
  it('rejects a server cut without retaining even its visible rows as evidence', async () => {
    const cut = { columns: ['id', 'name'], rows: [['jeddah', 'جدة']], truncated: true };
    const fetch = vi.fn(() => Promise.resolve(reply(200, cut)));
    vi.stubGlobal('fetch', fetch);
    const client = new QueryClient();
    const options = filterValuesOptions(board, 'city', true, { ...region, parent: 'west', parentUpdatedAt: Date.now() });
    const observer = new QueryObserver(client, options);
    const result = await observer.refetch();
    expect(result.error).toBeInstanceOf(LinkedListTruncatedError);
    expect(result.error).not.toHaveProperty('list');
    expect(result.data).toBeUndefined();
    expect(client.getQueryData(options.queryKey)).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('checks the raw row limit before removing duplicates', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(linkedReply(Array.from({ length: VALUE_LIST_LIMIT + 1 }, () => 'east'))));
    const client = new QueryClient();
    await expect(client.fetchQuery(filterValuesOptions(board, 'region', true, region))).rejects.toBeInstanceOf(LinkedListTruncatedError);
  });

  it('passes a missing proof to the board for a single coordinated retry', async () => {
    const fetch = vi.fn(() => Promise.resolve(reply(409, { code: 'conflict' })));
    vi.stubGlobal('fetch', fetch);
    const options = filterValuesOptions(board, 'city', true, { ...region, parent: 'east', parentUpdatedAt: Date.now() });
    const candidate = new QueryObserver(new QueryClient(), options);
    const result = await candidate.refetch();
    expect(result.error).toMatchObject({ status: 409, code: 'conflict' });
    expect(result.data).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('cannot cache a malformed or expired proof as an empty list', async () => {
    const wrongColumns = reply(200, { columns: ['id', 'label', 'extra'], rows: [], truncated: false });
    wrongColumns.headers.set('x-mijhar-ttl-ms', '60000');
    const missing = reply(200, { columns: ['id'], rows: [], truncated: false });
    for (const response of [wrongColumns, missing, linkedReply([], 0), linkedReply([], NaN)]) {
      vi.stubGlobal('fetch', () => Promise.resolve(response));
      const client = new QueryClient();
      const options = filterValuesOptions(board, 'region', true, region);
      await expect(client.fetchQuery(options)).rejects.toBeInstanceOf(Error);
      expect(client.getQueryData(options.queryKey)).toBeUndefined();
    }
  });

  it('keeps independent question lists usable even when cut', async () => {
    const cut = { columns: ['city'], rows: [['jeddah']], truncated: true };
    vi.stubGlobal('fetch', () => Promise.resolve(reply(200, cut)));
    const options = filterValuesOptions({ kind: 'questions', id: 42 }, 'city', true);
    expect(options.queryKey).toEqual(['questions', 42, 'filters', 'city', 'values']);
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 240_000 } } });
    const observer = new QueryObserver(client, options);
    expect(observer.options.staleTime).toBe(240_000);
    expect((await observer.refetch()).data).toMatchObject({ ok: true, list: { truncated: true } });
  });
});

describe('linked list lifetime', () => {
  it('does not turn a response that expired in transit into fresh proof', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(100_000);
    vi.stubGlobal('fetch', () => {
      now.mockReturnValue(100_500);
      return Promise.resolve(linkedReply(['east'], 500));
    });
    const options = filterValuesOptions(board, 'region', true, region);
    const client = new QueryClient();
    await expect(client.fetchQuery(options)).rejects.toBeInstanceOf(Error);
    expect(client.getQueryData(options.queryKey)).toBeUndefined();
  });

  it('deducts request time from the shorter server lifetime and renews only while successful', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(100_000);
    vi.stubGlobal('fetch', () => {
      now.mockReturnValue(100_500);
      return Promise.resolve(linkedReply(['east'], 8_000));
    });
    const options = filterValuesOptions(board, 'region', true, region);
    const observer = new QueryObserver(new QueryClient(), options);
    await observer.refetch();
    expect(options.staleTime?.(observer.getCurrentQuery())).toBe(7_500);
    expect(options.refetchInterval?.(observer.getCurrentQuery())).toBe(7_500);
    vi.stubGlobal('fetch', () => Promise.resolve(reply(403, { code: 'forbidden' })));
    expect((await observer.refetch()).error).toMatchObject({ status: 403, code: 'forbidden' });
    expect(options.refetchInterval?.(observer.getCurrentQuery())).toBe(false);
  });

  it('renews the parent first, even when the child was requested 50 seconds later', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(100_000);
    const calls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      calls.push(url);
      return Promise.resolve(linkedReply(url.includes('?') ? ['khobar'] : ['east']));
    });
    const client = new QueryClient();
    const regions = filterValuesOptions(board, 'region', true, region);
    const parent = new QueryObserver(client, regions);
    const first = await parent.refetch();
    const interval = regions.refetchInterval?.(parent.getCurrentQuery());
    expect(interval).toBeGreaterThan(50_000);
    expect(interval).toBeLessThan(60_000);
    now.mockReturnValue(150_000);
    const east = { ...region, parent: 'east', parentUpdatedAt: first.dataUpdatedAt };
    const cities = filterValuesOptions(board, 'city', true, east);
    const child = new QueryObserver(client, cities);
    await child.refetch();
    expect(cities.refetchInterval?.(child.getCurrentQuery())).toBe(false);
    expect(cities.staleTime?.(child.getCurrentQuery())).toBe(Number(interval) - 50_000);
    now.mockReturnValue(161_000);
    expect(filterValuesOptions(board, 'city', true, east).enabled).toBe(false);
    await child.refetch();
    expect(calls).toHaveLength(2);
    const updated = await parent.refetch();
    child.setOptions(filterValuesOptions(board, 'city', true, { ...east, parentUpdatedAt: updated.dataUpdatedAt }));
    await child.refetch();
    expect(calls.map((url) => url.split('/filters/')[1])).toEqual([
      'region/values', 'city/values?parent=east', 'region/values', 'city/values?parent=east',
    ]);
  });
});

it('never exposes a warm list from a broader scope while waiting for a restricted reply or denial', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(linkedReply(['khobar', 'shared']))
    .mockResolvedValueOnce(linkedReply(['shared']))
    .mockResolvedValueOnce(reply(403, { code: 'forbidden' }));
  vi.stubGlobal('fetch', fetch);
  const client = new QueryClient();
  const parentUpdatedAt = Date.now();
  const cities = (scope: string) => filterValuesOptions(board, 'city', true, { scope, parent: 'east', parentUpdatedAt });
  const observer = new QueryObserver(client, cities('A'));
  const stop = observer.subscribe(() => undefined);
  await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
  expect(observer.getCurrentResult().data).toMatchObject({ list: { options: [{ value: 'khobar' }, { value: 'shared' }] } });
  observer.setOptions(cities('B'));
  expect(observer.getCurrentResult().data).toBeUndefined();
  await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
  expect(observer.getCurrentResult().data).toMatchObject({ list: { options: [{ value: 'shared' }] } });
  observer.setOptions(cities('C'));
  expect(observer.getCurrentResult().data).toBeUndefined();
  await vi.waitFor(() => expect(observer.getCurrentResult().isError).toBe(true));
  expect(observer.getCurrentResult().data).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(3);
  stop();
});

describe('concurrent linked requests', () => {
  it('shares one pending request and retries a failure only on demand', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(reply(504, { code: 'query_timeout' }))
      .mockResolvedValueOnce(linkedReply(['khobar']));
    vi.stubGlobal('fetch', fetch);
    const client = new QueryClient();
    const options = filterValuesOptions(board, 'city', true, { ...region, parent: 'east', parentUpdatedAt: Date.now() });
    const first = new QueryObserver(client, options);
    const second = new QueryObserver(client, options);
    const stopFirst = first.subscribe(() => undefined);
    const stopSecond = second.subscribe(() => undefined);
    await vi.waitFor(() => expect(second.getCurrentResult().isError).toBe(true));
    expect(fetch).toHaveBeenCalledTimes(1);
    await second.refetch();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(first.getCurrentResult().data).toMatchObject({ ok: true, list: { options: [{ value: 'khobar' }] } });
    stopSecond();
    stopFirst();
    await vi.waitFor(() => expect(client.getQueryState(options.queryKey)).toBeUndefined());
  });

  it('discards late responses even after returning to the first region', async () => {
    const pending: { signal: AbortSignal; finish: (response: Response) => void }[] = [];
    vi.stubGlobal('fetch', (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise<Response>((finish) => pending.push({ signal, finish })));
    const client = new QueryClient();
    const parentUpdatedAt = Date.now();
    const cities = (parent: string) => filterValuesOptions(board, 'city', true, { ...region, parent, parentUpdatedAt });
    const observer = new QueryObserver(client, cities('east'));
    const stop = observer.subscribe(() => undefined);
    observer.setOptions(cities('west'));
    observer.setOptions(cities('east'));
    expect(pending.map(({ signal }) => signal.aborted)).toEqual([true, true, false]);
    pending[2]?.finish(linkedReply(['khobar', 'shared']));
    await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
    pending[1]?.finish(reply(403, { code: 'forbidden' }));
    pending[0]?.finish(linkedReply([]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(observer.getCurrentResult().error).toBeNull();
    expect(client.getQueryData(cities('east').queryKey)).toMatchObject({ rows: [['khobar'], ['shared']] });
    expect(client.getQueryState(cities('west').queryKey)).toBeUndefined();
    stop();
  });
});
