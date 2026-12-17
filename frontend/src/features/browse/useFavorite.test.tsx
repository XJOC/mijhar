import { MutationObserver } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import { queryClient as client } from '../../api/queryClient';
import { accessDenied, denyAccess, endSession } from '../../api/session';
import type { Me, WorkspaceTree } from '../../api/types';
import { showToast } from '../../components/toast';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY as treeKey } from '../workspace/useWorkspaceTree';
import { withFavorite } from './browseModel';
import { favoriteOptions } from './useFavorite';

vi.mock('../../components/toast', () => ({ showToast: vi.fn() }));

const me: Me = { id: 1, email: '', name: '', role: 'viewer', role_id: 2, access_revision: 'a' };
const tree: WorkspaceTree = {
  databases: [],
  projects: [{
    id: 1, name: 'sample', path_only: false, folders: [],
    dashboards: [{ id: 4, title: 'sample', favorite: false, card_count: 1, outline: [], updated_at: '' }],
  }],
};

afterEach(() => {
  client.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function pendingStar(favorite = true) {
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(treeKey, withFavorite(tree, 4, !favorite));
  let answer!: (response: Response) => void;
  const request = vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; }));
  vi.stubGlobal('fetch', request);
  const observer = new MutationObserver(client, favoriteOptions(client));
  const pending = observer.mutate({ id: 4, favorite });
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(client.getQueryData(treeKey)).toEqual(withFavorite(tree, 4, favorite));
  return async (status = 422) => {
    answer(Response.json({ code: 'invalid_input' }, { status }));
    await expect(pending).rejects.toThrow();
  };
}

test.each([true, false])('rolls back the unchanged optimistic star (%s)', async (favorite) => {
  const fail = await pendingStar(favorite);
  await fail();
  expect(client.getQueryData(treeKey)).toEqual(withFavorite(tree, 4, !favorite));
  expect(showToast).toHaveBeenCalledOnce();
});

test.each(['role', 'revision', 'account', 'logout', 'denied'])('late failure cannot restore content after %s', async (change) => {
  const fail = await pendingStar();
  if (change === 'logout') {
    vi.stubGlobal('window', { location: { replace: vi.fn() } });
    endSession(client);
  } else if (change === 'denied') denyAccess(client);
  else if (change === 'account') client.setQueryData(ME_QUERY_KEY, { ...me, id: 2 });
  else if (change === 'role') client.setQueryData(ME_QUERY_KEY, { ...me, role_id: 3 });
  else client.setQueryData(ME_QUERY_KEY, { ...me, access_revision: 'b' });
  await fail();
  expect(client.getQueryData(treeKey)).toBeUndefined();
  expect(showToast).not.toHaveBeenCalled();
});

test('an old forbidden response cannot deny a new login with the same identity', async () => {
  const fail = await pendingStar();
  client.clear();
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(treeKey, tree);
  await fail(403);
  expect(accessDenied()).toBe(false);
  expect(client.getQueryData(treeKey)).toEqual(tree);
});

test('a newer tree wins even when the star still matches', async () => {
  const fail = await pendingStar();
  const newer = withFavorite(tree, 4, true);
  client.setQueryData(treeKey, newer);
  await fail();
  expect(client.getQueryData(treeKey)).toEqual(newer);
});

test('a role switch during query cancellation skips the optimistic write and the request', async () => {
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(treeKey, tree);
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  const observer = new MutationObserver(client, favoriteOptions(client));
  const cancel = vi.spyOn(client, 'cancelQueries').mockImplementationOnce(async () => {
    client.setQueryData(ME_QUERY_KEY, { ...me, role_id: 3 });
    client.setQueryData(treeKey, tree);
  });
  try {
    await expect(observer.mutate({ id: 4, favorite: true })).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancel).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalled();
    expect(client.getQueryData(treeKey)).toEqual(tree);
  } finally {
    cancel.mockRestore();
  }
});
