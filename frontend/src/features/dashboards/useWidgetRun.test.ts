import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import { ME_QUERY_KEY } from '../auth/useMe';
import { dashboardQueryKey } from './useDashboard';
import { runRevision, widgetRunKey, widgetRunQuery } from './useWidgetRun';

afterEach(() => vi.unstubAllGlobals());

test('private runs keep the linked-filter prefix but cannot use the board or PDF cache', () => {
  const filters = { region: ['east'] };
  const standard = widgetRunKey(9, filters);
  expect(widgetRunQuery(9, filters).queryKey).toEqual(standard);
  const fresh = widgetRunQuery(9, filters, 'first');
  expect(fresh.queryKey.slice(0, 4)).toEqual(standard);
  expect(fresh.queryKey).not.toEqual(standard);
  expect(fresh.queryKey).not.toEqual(widgetRunQuery(9, filters, 'second').queryKey);
  expect(fresh).toMatchObject({ staleTime: 0, gcTime: 0, retry: false, refetchOnMount: 'always' });
});

test('an access check or a new read of identical data invalidates a run even in the same millisecond', () => {
  const client = new QueryClient();
  const user = { id: 2, role: 'viewer', access_revision: 'A' };
  const definition = dashboardQueryKey(42);
  const revision = () => runRevision(client, 42);
  client.setQueryData(definition, { id: 42 }, { updatedAt: 1 });
  expect(revision()).toBeNull();
  client.setQueryData(ME_QUERY_KEY, user, { updatedAt: 1 });
  const first = revision();
  expect(first).toBeTruthy();
  client.setQueryData(definition, { id: 42 }, { updatedAt: 1 });
  const second = revision();
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  client.setQueryData(ME_QUERY_KEY, { ...user, access_revision: 'B' }, { updatedAt: 1 });
  expect(revision()).not.toBe(second);
  client.setQueryData(ME_QUERY_KEY, user, { updatedAt: 1 });
  expect(revision()).not.toBe(second);
  for (const query of client.getQueryCache().getAll()) {
    query.setState({ isInvalidated: true });
    expect(revision()).toBeNull();
    query.setState({ isInvalidated: false });
    query.setState({ fetchStatus: 'fetching' });
    expect(revision()).toBeNull();
    query.setState({ fetchStatus: 'idle', status: 'error' });
    expect(revision()).toBeNull();
    query.setState({ status: 'success' });
  }
  client.clear();
});

test('an unverified run stays idle even if refreshed and never falls back to the ordinary query', async () => {
  const client = new QueryClient();
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  client.setQueryData(widgetRunKey(9, {}), { columns: ['gross'], rows: [[417]], truncated: false });
  const observer = new QueryObserver(client, widgetRunQuery(9, {}, null));
  const stop = observer.subscribe(() => undefined);
  expect(observer.getCurrentResult().isPending).toBe(true);
  await observer.refetch();
  expect(fetcher).not.toHaveBeenCalled();
  expect(observer.getCurrentResult().data).toBeUndefined();
  stop();
  client.clear();
});
