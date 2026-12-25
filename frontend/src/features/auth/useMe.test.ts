import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { checkEarly, readMe } from './useMe';

const page = Object.assign(new EventTarget(), { hidden: false });
const view = new EventTarget();
const requests: AbortSignal[] = [];

function check() {
  const guard = new AbortController();
  return { guard, answer: readMe({ signal: guard.signal }) };
}

beforeEach(() => {
  requests.length = 0;
  page.hidden = false;
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', view);
  vi.stubGlobal('fetch', vi.fn(async (_path: string, { signal }: { signal: AbortSignal }) => {
    requests.push(signal);
    return Response.json({ id: requests.length });
  }));
});

afterEach(() => vi.unstubAllGlobals());

test('the guard takes the early answer once, and later checks ask again', async () => {
  checkEarly();
  await expect(check().answer).resolves.toEqual({ id: 1 });
  expect(requests).toHaveLength(1);
  await expect(check().answer).resolves.toEqual({ id: 2 });
});

test('leaving before the guard is up spoils the early answer', async () => {
  checkEarly();
  view.dispatchEvent(new Event('blur'));
  expect(requests[0]?.aborted).toBe(true);
  await expect(check().answer).resolves.toEqual({ id: 2 });
});

test('leaving after the guard took it cancels only through the guard', () => {
  checkEarly();
  const { guard } = check();
  view.dispatchEvent(new Event('blur'));
  expect(requests[0]?.aborted).toBe(false);
  guard.abort();
  expect(requests[0]?.aborted).toBe(true);
});

test('a page opened in the background asks nothing until it is seen', () => {
  page.hidden = true;
  checkEarly();
  expect(requests).toHaveLength(0);
});

test('an early failure reaches the guard', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'unauthenticated' }, { status: 401 })));
  checkEarly();
  await expect(check().answer).rejects.toMatchObject({ status: 401 });
});
