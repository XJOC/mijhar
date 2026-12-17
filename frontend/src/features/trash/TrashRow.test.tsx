import { QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';

import { queryClient as client } from '../../api/queryClient';
import { denyAccess } from '../../api/session';
import { purgeTrashed, restoreTrashed, TRASH_KEY, type TrashItem } from '../../api/trash';
import type { Me } from '../../api/types';
import { dismissToast, getToast } from '../../components/toast';
import { ME_QUERY_KEY } from '../auth/useMe';
import { useRowActions } from './TrashRow';

vi.mock('../../api/trash', async (load) => ({
  ...await load<typeof import('../../api/trash')>(),
  restoreTrashed: vi.fn(),
  purgeTrashed: vi.fn(),
}));

const me: Me = { id: 1, name: '', email: 'one@example.test', role: 'admin', access_revision: 'a' };
const item: TrashItem = {
  kind: 'dashboard', id: 7, folder_id: 2, title: 'Private board', trashed_at: '2026-12-10 12:00:00', delete_lock: null,
};

afterEach(() => {
  dismissToast();
  client.clear();
  vi.restoreAllMocks();
});

async function pending(action: 'restore' | 'purge') {
  client.setQueryData(ME_QUERY_KEY, me);
  const gone = vi.fn();
  let actions!: ReturnType<typeof useRowActions>;
  function Row() {
    actions = useRowActions(item, gone);
    return null;
  }
  renderToStaticMarkup(<QueryClientProvider client={client}><Row /></QueryClientProvider>);
  const request = vi.mocked(action === 'restore' ? restoreTrashed : purgeTrashed);
  let finish!: () => void;
  const started = new Promise<void>((start) => {
    request.mockImplementationOnce(() => new Promise<null>((resolve) => {
      finish = () => resolve(null);
      start();
    }));
  });
  const result = actions[action].mutateAsync(undefined);
  await started;
  return { gone, complete: () => { finish(); return result; } };
}

for (const action of ['restore', 'purge'] as const) {
  test.each(['account', 'revision', 'denied', 'return'])('%s change drops a late ' + action, async (change) => {
    const { gone, complete } = await pending(action);
    if (change === 'denied') denyAccess(client);
    else client.setQueryData(ME_QUERY_KEY, change === 'account' ? { ...me, id: 2 } : { ...me, access_revision: 'b' });
    if (change === 'return') client.setQueryData(ME_QUERY_KEY, me);
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await complete();
    expect(gone).not.toHaveBeenCalled();
    expect(getToast()).toBeNull();
    expect(invalidate).not.toHaveBeenCalled();
  });

  test(action + ' confirms once without copying the old title', async () => {
    const { gone, complete } = await pending(action);
    client.setQueryData(ME_QUERY_KEY, { ...me });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await complete();
    expect(gone).toHaveBeenCalledOnce();
    expect(getToast()?.text).toBeTruthy();
    expect(getToast()?.text).not.toContain(item.title);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: TRASH_KEY });
  });
}

test('revoking the role while search cancellation is pending leaves the new index alone', async () => {
  const { complete } = await pending('restore');
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => { resume = resolve; });
  const cancel = vi.spyOn(client, 'cancelQueries').mockReturnValueOnce(paused);
  await complete();
  expect(cancel).toHaveBeenCalledOnce();
  client.setQueryData(ME_QUERY_KEY, { ...me, role: 'viewer' });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  resume();
  await paused;
  expect(invalidate).not.toHaveBeenCalled();
  expect(getToast()).toBeNull();
});
