import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { filterValuesOptions, wantsValues } from './useFilterValues';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('wantsValues', () => {
  it('asks for the list when the filter is open, or when the link holds a value to name', () => {
    expect(wantsValues(false, [])).toBe(false);
    expect(wantsValues(true, [])).toBe(true);
    expect(wantsValues(false, ['2'])).toBe(true);
    expect(wantsValues(true, ['2'])).toBe(true);
  });
});

interface Filter {
  name: string;
  value: string[];
}

/** Opens a dashboard of these filters on one cache and counts the list requests it sends. */
async function openDashboard(filters: Filter[], respond: () => Response = () => list()): Promise<{ calls: string[]; client: QueryClient }> {
  const calls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    calls.push(url);
    return Promise.resolve(respond());
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 240_000 } } });
  const observers = filters.map(
    (filter) => new QueryObserver(client, filterValuesOptions({ kind: 'dashboards', id: 7 }, filter.name, wantsValues(false, filter.value))),
  );
  const unsubscribe = observers.map((observer) => observer.subscribe(() => undefined));
  await vi.waitFor(() => {
    expect(client.isFetching()).toBe(0);
  });
  unsubscribe.forEach((stop) => stop());
  return { calls, client };
}

function list(): Response {
  return new Response(JSON.stringify({ columns: ['id', 'name'], rows: [[1, 'الرياض'], [2, 'جدة']], truncated: false }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('the lists a dashboard asks for when it opens', () => {
  it('sends no list request for two filters with no value in the link', async () => {
    const { calls } = await openDashboard([
      { name: 'city', value: [] },
      { name: 'product', value: [] },
    ]);
    expect(calls).toHaveLength(0);
  });

  it('sends one request for the filter that has a value, none for the other', async () => {
    const { calls } = await openDashboard([
      { name: 'city', value: ['2'] },
      { name: 'product', value: [] },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('/filters/city/values');
  });

  it('opens that filter later with the same key, so nothing more is sent', async () => {
    const { calls, client } = await openDashboard([{ name: 'city', value: ['2'] }]);
    const opened = new QueryObserver(client, filterValuesOptions({ kind: 'dashboards', id: 7 }, 'city', wantsValues(true, ['2'])));
    const stop = opened.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(opened.getCurrentResult().data?.ok).toBe(true);
    });
    stop();
    expect(calls).toHaveLength(1);
  });

  it('keeps the value on the chip and the dashboard standing when the list fails', async () => {
    const failing = () => new Response(JSON.stringify({ code: 'query_timeout' }), { status: 504, headers: { 'Content-Type': 'application/json' } });
    const { calls, client } = await openDashboard([{ name: 'city', value: ['2'] }], failing);
    expect(calls).toHaveLength(1);
    expect(client.getQueryState(filterValuesOptions({ kind: 'dashboards', id: 7 }, 'city', true).queryKey)?.status).toBe('error');
  });
});
