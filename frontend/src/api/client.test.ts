import { afterEach, expect, test, vi } from 'vitest';

import { ApiError, apiSend } from './client';

afterEach(() => vi.unstubAllGlobals());

function reply(status: number, headers: Record<string, string>, body: unknown) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status, headers }))));
}

async function failure(): Promise<unknown> {
  return apiSend('POST', '/auth/password', {}).catch((error: unknown) => error);
}

test('a 429 carries the seconds from Retry-After', async () => {
  reply(429, { 'Retry-After': '842' }, { code: 'too_many_attempts' });
  const error = await failure();
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 429, code: 'too_many_attempts', retryAfterSeconds: 842 });
});

test('a missing or non-numeric Retry-After reads as absent', async () => {
  reply(429, {}, { code: 'too_many_attempts' });
  expect(await failure()).toMatchObject({ retryAfterSeconds: null });
  reply(429, { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' }, { code: 'too_many_attempts' });
  expect(await failure()).toMatchObject({ retryAfterSeconds: null });
});
