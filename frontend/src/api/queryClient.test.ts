import { onlineManager } from '@tanstack/react-query';
import { afterEach, expect, test } from 'vitest';

import { ME_QUERY_KEY } from '../features/auth/useMe';
import { ApiError } from './client';
import { queryClient } from './queryClient';
import { accessDenied } from './session';
import type { Me } from './types';

const me: Me = { id: 3, email: '', name: '', role: 'admin', access_revision: 'one' };
const board = ['dashboards', 7];

/** A save the server turned down, sent the way every screen sends one. */
async function refuse(error: ApiError) {
  queryClient.setQueryData(ME_QUERY_KEY, me);
  queryClient.setQueryData(board, 'on screen');
  const save = queryClient.getMutationCache().build(queryClient, { mutationFn: () => Promise.reject(error) });
  await expect(save.execute(undefined)).rejects.toBe(error);
}

// Signing out is what lifts a denial.
afterEach(() => queryClient.clear());

test('a refused change leaves the page and what it shows in place', async () => {
  for (const error of [new ApiError(403, 'edit_locked'), new ApiError(403, 'sql_not_allowed'), new ApiError(409, 'board_shared')]) {
    await refuse(error);
    expect(accessDenied()).toBe(false);
    expect(queryClient.getQueryData(board)).toBe('on screen');
  }
});

test('a lost right closes the page and drops what it showed', async () => {
  await refuse(new ApiError(403, 'forbidden'));
  expect(accessDenied()).toBe(true);
  expect(queryClient.getQueryData(board)).toBeUndefined();
});

test('without a connection a read and a save fail at once instead of waiting for one', async () => {
  const unreachable = new TypeError('Failed to fetch');
  onlineManager.setOnline(false);
  try {
    await expect(queryClient.fetchQuery({ queryKey: board, queryFn: () => Promise.reject(unreachable) })).rejects.toBe(unreachable);
    const save = queryClient.getMutationCache().build(queryClient, { mutationFn: () => Promise.reject(unreachable) });
    await expect(save.execute(undefined)).rejects.toBe(unreachable);
  } finally {
    onlineManager.setOnline(true);
  }
});
