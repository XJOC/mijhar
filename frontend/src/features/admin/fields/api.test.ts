import { afterEach, expect, test, vi } from 'vitest';

import {
  confirmFields, previewFields, readCatalog, readSettings, revokeFields, suspendFields,
  type Choice, type Draft, type Preview, type Settings,
} from './api';

const base = '/api/v1/admin/projects/12/fields';
const tables = [{ name: 'orders', columns: ['amount'] }];
const draft: Draft = {
  revision: 5,
  roles: [
    { role_id: 1, mode: 'none' },
    { role_id: 2, mode: 'all', builder_only: false },
    { role_id: 3, mode: 'selected', builder_only: true, tables },
  ],
};

function reply(body: unknown, status = 200) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return (method: string, suffix: string, payload?: unknown, signal?: AbortSignal) => {
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(base + suffix);
    expect(init?.method ?? 'GET').toBe(method);
    expect(init?.credentials).toBe('same-origin');
    if (signal) expect(init?.signal).toBe(signal);
    if (payload === undefined) {
      expect(init?.body).toBeUndefined();
    } else {
      expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
      expect(JSON.parse(String(init?.body))).toEqual(payload);
    }
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('settings omit selections until a specific role is requested', async () => {
  const { signal } = new AbortController();
  const summary: Settings = {
    state: 'protected',
    revision: 5,
    roles: [
      { id: 1, name: 'First', users: 0, mode: 'none', builder_only: null },
      { id: 3, name: 'Third', users: 2, mode: 'selected', builder_only: true },
    ],
  };
  const checkSummary = reply(summary);
  expect(await readSettings(12, undefined, signal)).toEqual(summary);
  checkSummary('GET', '', undefined, signal);

  const roles = summary.roles.map(role => role.id === 3 ? { ...role, tables } : role);
  const detail = { ...summary, roles };
  const checkDetail = reply(detail);
  expect(await readSettings(12, 3, signal)).toEqual(detail);
  checkDetail('GET', '?role_id=3', undefined, signal);
});

test('catalog explicitly loads typed columns from the tables envelope', async () => {
  const { signal } = new AbortController();
  const choices: Choice[] = [{ name: 'orders', columns: [{ name: 'amount', column_type: 'decimal' }] }];
  const check = reply({ tables: choices });
  expect(await readCatalog(12, signal)).toEqual(choices);
  check('GET', '/catalog', undefined, signal);
});

test('review pages and confirmation keep the same draft and tokens in JSON only', async () => {
  const item = { kind: 'dashboard', id: 7, title: 'Example', role_id: null, effect: 'blocked', count: 1 };
  const first: Preview = { impact: { items: [item], total: 2 }, next: 'cursor', review: null };
  const checkFirst = reply(first);
  expect(await previewFields(12, draft)).toEqual(first);
  checkFirst('POST', '/preview', draft);

  const last: Preview = {
    impact: { items: [{ ...item, id: 8, role_id: 3 }], total: 2 }, next: null, review: 'ticket',
  };
  const checkLast = reply(last);
  expect(await previewFields(12, draft, 'cursor')).toEqual(last);
  checkLast('POST', '/preview', { ...draft, next: 'cursor' });

  const checkSave = reply({ revision: 6 });
  expect(await confirmFields(12, draft, 'ticket')).toEqual({ revision: 6 });
  checkSave('PUT', '', { ...draft, review: 'ticket', confirm_losses: true });
});

test('local removals and suspension need no catalog or review', async () => {
  for (const remove of ['all', tables] as const) {
    const check = reply({ revision: 6 });
    expect(await revokeFields(12, 5, 3, remove)).toEqual({ revision: 6 });
    check('POST', '/revoke', { revision: 5, role_id: 3, remove });
  }
  const check = reply({ revision: 7 });
  expect(await suspendFields(12, 6)).toEqual({ revision: 7 });
  check('POST', '/suspend', { revision: 6 });
});

test('a stale review propagates the conflict without retrying', async () => {
  const check = reply({ code: 'conflict' }, 409);
  await expect(confirmFields(12, draft, 'expired')).rejects.toMatchObject({ status: 409, code: 'conflict' });
  check('PUT', '', { ...draft, review: 'expired', confirm_losses: true });
});

test('an empty success response is not a revision receipt', async () => {
  reply(undefined);
  await expect(suspendFields(12, 5)).rejects.toThrow();
});
