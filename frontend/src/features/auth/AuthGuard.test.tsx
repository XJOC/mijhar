import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';

import { ApiError } from '../../api/client';
import { queryClient as client } from '../../api/queryClient';
import { endSession } from '../../api/session';
import { ValueListFilter } from '../dashboards/ValueListFilter';
import { IDENTITY_KEY } from '../identity/brand';
import type { Me } from '../../api/types';
import { AuthGuard } from './AuthGuard';
import { ME_QUERY_KEY, watchReturn } from './useMe';

vi.mock('../../components/AppLayout', () => ({ AppLayout: () => <div>private page</div> }));

const me: Me = { id: 1, name: '', email: 'a@example.test', role: 'viewer', access_revision: 'one' };
const card = ['widgets', 2];
const values = ['dashboards', 1, 'filters', 'city', 'values'];

function page() {
  return renderToStaticMarkup(<QueryClientProvider client={client}><AuthGuard /></QueryClientProvider>);
}

afterEach(() => {
  client.clear();
  vi.unstubAllGlobals();
});

function warm() {
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(values, 'private label');
  const abort = vi.fn();
  void client.fetchQuery({
    queryKey: card,
    queryFn: ({ signal }) => new Promise<string>(() => signal.addEventListener('abort', () => abort())),
  }).catch(() => undefined);
  return abort;
}

test.each([{ id: 2 }, { access_revision: 'two' }, { role_id: 3 }])('new access cancels old work and drops lists %o', (change) => {
  const abort = warm();
  client.setQueryData(ME_QUERY_KEY, { ...me });
  expect(abort).not.toHaveBeenCalled();
  expect(client.getQueryData(values)).toBe('private label');
  client.setQueryData(ME_QUERY_KEY, { ...me, ...change });
  expect(abort).toHaveBeenCalledOnce();
  expect(client.getQueryState(values)).toBeUndefined();
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual({ ...me, ...change });
});

test('the public identity outlives the first check and a change of access, even while it loads', () => {
  const abort = vi.fn();
  void client.fetchQuery({
    queryKey: IDENTITY_KEY,
    queryFn: ({ signal }) => new Promise<string>(() => signal.addEventListener('abort', () => abort())),
  }).catch(() => undefined);
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(ME_QUERY_KEY, { ...me, access_revision: 'two' });
  expect(abort).not.toHaveBeenCalled();
  expect(client.getQueryState(IDENTITY_KEY)?.fetchStatus).toBe('fetching');
});

test('a denied refresh drops warm answers and stops the page without logging out or replaying', async () => {
  const abort = warm();
  expect(page()).toContain('private page');
  const error = new ApiError(403, 'forbidden');
  const queryFn = vi.fn().mockRejectedValue(error);
  await expect(client.fetchQuery({ queryKey: values, queryFn, staleTime: 0 })).rejects.toBe(error);
  expect(abort).toHaveBeenCalledOnce();
  expect(client.getQueryData(values)).toBeUndefined();
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual(me);
  expect(page()).not.toContain('private page');
  expect(page()).toContain('role="alert"');
  const home = page().match(/<a [^>]*>/)?.[0];
  expect(home).toContain('href="/"');
  expect(home).toContain('max-phone:min-h-11');
  expect(home).toContain('h-auto!');
  expect(home).toContain('whitespace-normal!');
  expect(queryFn).toHaveBeenCalledOnce();
});

test('a warm page stays covered during revalidation', async () => {
  client.setQueryData(ME_QUERY_KEY, me);
  const check = client.fetchQuery({ queryKey: ME_QUERY_KEY, staleTime: 0, queryFn: async () => me });
  expect(page()).not.toContain('private page');
  await check;
  expect(page()).toContain('private page');
});

test('visibility and focus together trigger one check per return', () => {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  const check = vi.fn();
  const stop = watchReturn(vi.fn(), check);
  win.dispatchEvent(new Event('blur'));
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(check).not.toHaveBeenCalled();
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('focus'));
  expect(check).toHaveBeenCalledOnce();
  stop();
  win.dispatchEvent(new Event('blur'));
  win.dispatchEvent(new Event('focus'));
  expect(check).toHaveBeenCalledOnce();
});

test('an earlier session check cannot overwrite a later sign-in', async () => {
  client.setQueryData(ME_QUERY_KEY, me);
  const old = client.fetchQuery({ queryKey: ME_QUERY_KEY, staleTime: 0, queryFn: async () => me });
  const next = { ...me, id: 2 };
  client.setQueryData(ME_QUERY_KEY, next);
  await old.catch(() => undefined);
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual(next);
});

test('a forbidden mutation also cancels reads and retains the session', async () => {
  const abort = warm();
  const error = new ApiError(403, 'forbidden');
  const mutation = client.getMutationCache().build(client, { mutationFn: async () => { throw error; } });
  await expect(mutation.execute(undefined)).rejects.toBe(error);
  expect(abort).toHaveBeenCalledOnce();
  expect(client.getMutationCache().getAll()).toHaveLength(0);
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual(me);
  expect(page()).not.toContain('private page');
});

test('a failed check keeps warm data covered and offers retry', async () => {
  client.setQueryData(ME_QUERY_KEY, me);
  const error = new Error('offline');
  const queryFn = vi.fn().mockRejectedValue(error);
  await expect(client.fetchQuery({ queryKey: ME_QUERY_KEY, staleTime: 0, queryFn })).rejects.toBe(error);
  expect(page()).not.toContain('private page');
  expect(page()).toContain('role="alert"');
  expect(page()).toContain('<button');
});

test('logout aborts reads and removes the session itself', () => {
  const replace = vi.fn();
  vi.stubGlobal('window', { location: { replace } });
  const abort = warm();
  endSession(client);
  expect(abort).toHaveBeenCalledOnce();
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(replace).toHaveBeenCalledOnce();
});

test('the chip drops a cached label on a denied refresh even before global removal', async () => {
  const local = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } });
  local.setQueryData(values, { columns: ['id', 'name'], rows: [[1, 'private label']], truncated: false });
  function chip() {
    return renderToStaticMarkup(
      <QueryClientProvider client={local}>
        <ValueListFilter
          owner={{ kind: 'dashboards', id: 1 }}
          filter={{ name: 'city', label: 'City', kind: 'text', multiple: true, allowed_values: [] }}
          value={['1']}
          onApply={() => undefined}
        />
      </QueryClientProvider>,
    );
  }
  expect(chip()).toContain('private label');
  const error = new ApiError(403, 'forbidden');
  await expect(local.fetchQuery({ queryKey: values, queryFn: async () => { throw error; } })).rejects.toBe(error);
  expect(chip()).not.toContain('private label');
  local.clear();
});
