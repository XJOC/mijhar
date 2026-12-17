import { QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import { queryClient as client } from '../../api/queryClient';
import { markSearchStale, SEARCH_INDEX_KEY, type SearchIndex } from '../../api/search';
import { denyAccess, endSession } from '../../api/session';
import type { Me } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { searchOptions } from './useSearchIndex';

const me: Me = { id: 1, email: '', name: '', role: 'viewer', role_id: 2, access_revision: 'a' };
const index: SearchIndex = { folders: [], dashboards: [], cards: [], databases: [], questions: [], truncated: false };

afterEach(() => {
  client.clear();
  vi.unstubAllGlobals();
});

function closeWhileLoading() {
  client.setQueryData(ME_QUERY_KEY, me);
  let answer!: (response: Response) => void;
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => new Promise<Response>((resolve) => { answer = resolve; }));
  vi.stubGlobal('fetch', request);
  const observer = new QueryObserver(client, searchOptions);
  const close = observer.subscribe(() => undefined);
  const pending = observer.getCurrentQuery().promise;
  close();
  const signal = request.mock.calls[0]?.[1].signal;
  expect(signal?.aborted).toBe(false);
  return { request, signal, pending, finish: () => answer(Response.json(index)) };
}

test('closing search and checking the same session keep one slow request', async () => {
  const { request, pending, finish } = closeWhileLoading();
  client.setQueryData(ME_QUERY_KEY, { ...me });
  finish();
  await pending;
  expect(client.getQueryData(SEARCH_INDEX_KEY)).toEqual(index);
  const close = new QueryObserver(client, searchOptions).subscribe(() => undefined);
  expect(request).toHaveBeenCalledOnce();
  close();
});

test.each(['role', 'revision', 'logout', 'denied', 'invalidation'])('aborts inactive search on %s', async (change) => {
  const { signal, pending, finish } = closeWhileLoading();
  const dropped = expect(pending).rejects.toThrow();
  if (change === 'logout') {
    vi.stubGlobal('window', { location: { replace: vi.fn() } });
    endSession(client);
  } else if (change === 'denied') denyAccess(client);
  else if (change === 'invalidation') await markSearchStale(client);
  else client.setQueryData(ME_QUERY_KEY, { ...me, ...(change === 'role' ? { role_id: 3 } : { access_revision: 'b' }) });
  expect(signal?.aborted).toBe(true);
  finish();
  await dropped;
  expect(client.getQueryData(SEARCH_INDEX_KEY)).toBeUndefined();
});
