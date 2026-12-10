import { afterEach, expect, test, vi } from 'vitest';

import { purgeTrashed, restoreTrashed, trashQuery } from './trash';

const calls: [string, string][] = [];

function answer(status: number, body: string | null = null) {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push([init?.method ?? 'GET', url]);
    return Promise.resolve(new Response(body, { status }));
  });
}

afterEach(() => {
  calls.length = 0;
  vi.unstubAllGlobals();
});

test('the list, a restore and a permanent delete each go to their own address', async () => {
  answer(200, '{"items":[],"truncated":false}');
  await trashQuery().queryFn({ signal: new AbortController().signal });
  answer(204);
  await restoreTrashed({ kind: 'dashboard', id: 4 });
  await purgeTrashed({ kind: 'question', id: 9 });
  expect(calls).toEqual([
    ['GET', '/api/v1/admin/trash'],
    ['POST', '/api/v1/admin/trash/dashboard/4/restore'],
    ['DELETE', '/api/v1/admin/trash/question/9'],
  ]);
});
