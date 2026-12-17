import { afterEach, expect, test, vi } from 'vitest';

import { queryClient as client } from '../api/queryClient';
import { denyAccess } from '../api/session';
import type { Me } from '../api/types';
import { ME_QUERY_KEY } from '../features/auth/useMe';
import { dismissToast, getToast, showToast } from './toast';

const me: Me = { id: 1, name: '', email: 'one@example.test', role: 'viewer', role_id: 4, access_revision: 'a' };

afterEach(() => {
  dismissToast();
  client.clear();
});

function move() {
  client.setQueryData(ME_QUERY_KEY, me);
  const run = vi.fn();
  showToast({ text: 'Private board → Private folder', action: { label: 'Undo', run } }, 8);
  const undo = getToast()?.action;
  expect(undo).toBeDefined();
  return { run, undo };
}

test.each(['account', 'role', 'revision', 'denied', 'logout'])('%s removes the message and disables retained undo', (change) => {
  const { run, undo } = move();
  if (change === 'logout') client.clear();
  else if (change === 'denied') denyAccess(client);
  else if (change === 'role') client.setQueryData(ME_QUERY_KEY, { ...me, role_id: 8 });
  else if (change === 'account') client.setQueryData(ME_QUERY_KEY, { ...me, id: 2 });
  else client.setQueryData(ME_QUERY_KEY, { ...me, access_revision: 'b' });
  expect(getToast()).toBeNull();
  client.setQueryData(ME_QUERY_KEY, me);
  undo?.run();
  expect(run).not.toHaveBeenCalled();
});

test('a refresh with unchanged access keeps undo available', () => {
  const { run } = move();
  client.setQueryData(ME_QUERY_KEY, { ...me });
  getToast()?.action?.run();
  expect(run).toHaveBeenCalledOnce();
});
