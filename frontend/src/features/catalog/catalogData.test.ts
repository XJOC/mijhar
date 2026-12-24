import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import type { Model } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { accessKey, trackAccess } from '../../api/session';
import type { Me } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { emptyDef } from '../builder/defOps';
import { catalogQuery, watchSourceLoss } from './catalogData';

const me: Me = { id: 1, name: '', role: 'viewer', email: '', access_revision: 'first' };
const destination = { projectId: 2, folderId: 5 };
const model: Model = {
  id: 7, question_id: 9, project_id: 2, active: true, revision: 3,
  definition: { name: 'Shipments', description: 'Daily', grain: 'A shipment', row_stamp: 'private', fields: [] },
};
const stopped = { ...model, id: 8, question_id: 10, active: false };

function setup(user = me) {
  const client = new QueryClient();
  trackAccess(client);
  client.setQueryData(ME_QUERY_KEY, user);
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  return { client, request, access: { identity: accessKey(user), admin: user.role === 'admin' } };
}

afterEach(() => vi.unstubAllGlobals());

test('the list, search and direct selection only receive published models on this project', async () => {
  const { client, request, access } = setup();
  const other = { ...model, id: 11, project_id: 6 };
  request.mockImplementation(async (url) => Response.json(url === '/api/v1/auth/me' ? me : [model, stopped, other, { ...other, revision: 0, project_id: 2 }]));
  expect(await client.fetchQuery(catalogQuery(destination, access))).toEqual({ kind: 'list', models: [model] });
  for (const modelId of [8, 11, 99]) {
    expect(await client.fetchQuery(catalogQuery({ ...destination, modelId }, access))).toBeNull();
  }
  expect(request.mock.calls[0]?.[0]).toBe('/api/v1/catalog/models?project_id=2&folder_id=5');
});

test('admin review uses the current revision even for a stopped model, never retaining query text', async () => {
  const user = { ...me, role: 'admin' as const };
  const { client, request, access } = setup(user);
  request.mockResolvedValueOnce(Response.json([model, stopped])).mockResolvedValueOnce(Response.json({
    id: 10, project_id: 2, title: 'Source', can_build: true, lock: null, builder: { ...emptyDef(), table: 'items' },
    filters: [], sql_query: 'private query',
  })).mockResolvedValueOnce(Response.json(user));
  const result = await client.fetchQuery(catalogQuery({ ...destination, questionId: 10 }, access));
  expect(result).toEqual({ kind: 'edit', title: 'Source', model: stopped, questionId: 10 });
  expect(request.mock.calls[1]?.[0]).toBe('/api/v1/questions/10');
  expect(JSON.stringify(client.getQueriesData({}))).not.toContain('private query');
});

test('a removed question does not fall through to creating a new model', async () => {
  const user = { ...me, role: 'admin' as const };
  const { client, request, access } = setup(user);
  const options = catalogQuery({ ...destination, questionId: 10 }, access);
  client.setQueryData(options.queryKey, { kind: 'edit', title: 'Gone', questionId: 10, model: stopped });
  request.mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json({ code: 'not_found' }, { status: 404 }))
    .mockResolvedValueOnce(Response.json(user));
  expect(await client.fetchQuery(options)).toBeNull();
  expect(client.getQueryData(options.queryKey)).toBeNull();
});

test('a revision change at delivery clears the catalog and old content before showing a selection', async () => {
  const { client, request, access } = setup();
  const fresh = { ...me, access_revision: 'next' };
  client.setQueryData(['widgets', 4], 'old result');
  request.mockResolvedValueOnce(Response.json([model])).mockResolvedValueOnce(Response.json(fresh));
  await expect(client.fetchQuery(catalogQuery({ ...destination, modelId: 7 }, access))).rejects.toBeDefined();
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual(fresh);
  expect(client.getQueriesData({ queryKey: ['catalog'] })).toEqual([]);
  expect(client.getQueryData(['widgets', 4])).toBeUndefined();
});

test('late responses cannot request a title or replace a newer identity after cancellation', async () => {
  const { client, request, access } = setup({ ...me, role: 'admin' });
  request.mockResolvedValueOnce(Response.json([model]));
  const pending = client.fetchQuery(catalogQuery({ ...destination, questionId: 9 }, access));
  client.setQueryData(ME_QUERY_KEY, me);
  await expect(pending).rejects.toBeDefined();
  expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
  expect(client.getQueriesData({ queryKey: ['catalog'] })).toEqual([]);
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual(me);
});

test('only withdrawn access in an active source tool closes the parent, not an unavailable placement or a network error', async () => {
  const { client } = setup();
  const close = vi.fn();
  const unsubscribe = watchSourceLoss(client, close);
  for (const [tool, status] of [['placement', 404], ['metrics', 500], ['model-source', 404], ['metrics', 404]] as const) {
    const observer = new QueryObserver(client, {
      queryKey: ['catalog', tool, status],
      queryFn: () => Promise.reject(new ApiError(status, null)),
      retry: false,
      gcTime: 0,
    });
    const unmount = observer.subscribe(() => undefined);
    await observer.refetch({ cancelRefetch: false });
    unmount();
  }
  expect(close).toHaveBeenCalledTimes(2);
  unsubscribe();
});
