import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { accessKey, trackAccess } from '../../../api/session';
import type { Me } from '../../../api/types';
import { t } from '../../../i18n';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { adminKeys } from '../adminQueries';
import type { Decision, Settings } from './api';
import { FieldsPage, editFields, initialEdit } from './FieldsPage';
import { fieldKey, refreshAccess } from './useFieldSettings';

const waiting = vi.hoisted(() => vi.fn((): { id: number; name: string }[] => []));
vi.mock('./RoleDecisions', () => ({ RoleDecisions: () => <div>role choices</div>, waiting }));
vi.mock('./ImpactReview', () => ({ ImpactReview: () => <div>review</div> }));

const me: Me = { id: 1, role: 'admin', name: '', email: '', access_revision: 'a' };
const project = { id: 7, name: 'Sample database', kind: 'mysql', is_active: true };
const settings: Settings = {
  revision: 2, state: 'legacy', roles: [{ id: 3, name: 'Sample role', users: 2, mode: 'all' }],
};
const key = fieldKey(project.id, accessKey(me));
let client: QueryClient;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  trackAccess(client);
  client.setQueryData(ME_QUERY_KEY, me);
});

afterEach(() => {
  client.clear();
  waiting.mockReset().mockReturnValue([]);
});

function page(id = '7', state?: { saved: boolean }) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/settings/databases/' + id + '/fields', state }]}>
        <Routes>
          <Route path="/settings/databases/:id/fields" element={<FieldsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('waits for the project and then settings, with recovery on failure', async () => {
  expect(page()).toContain('aria-busy="true"');
  client.setQueryData(adminKeys.projects, [project]);
  expect(page()).toContain('aria-busy="true"');
  await expect(client.fetchQuery({ queryKey: key, queryFn: async () => { throw new Error(); } })).rejects.toThrow();
  expect(page()).toContain(t('fieldPage.failed'));
  expect(page()).toContain(t('action.retry'));
  expect(page()).not.toContain('role choices');
});

test('rejects invalid, missing, unsupported and non-admin access before showing decisions', () => {
  client.setQueryData(adminKeys.projects, [{ ...project, kind: 'sqlite' }]);
  client.setQueryData(key, settings);
  expect(page('7e0')).toContain(t('page.not_found'));
  expect(page('8')).toContain(t('page.not_found'));
  expect(page()).toContain(t('fieldPage.unsupported'));
  client.setQueryData(ME_QUERY_KEY, { ...me, role: 'viewer' });
  expect(page()).toContain(t('errors.forbidden'));
});

test('empty roles do not hide emergency suspension', () => {
  client.setQueryData(adminKeys.projects, [project]);
  client.setQueryData(key, { ...settings, state: 'protected', roles: [] });
  expect(page()).toContain(t('fieldPage.empty'));
  expect(page()).toContain(t('fieldRevoke.suspend_now'));
  expect(page()).not.toContain(t('fieldPage.preview'));
});

test.each(['legacy', 'protected', 'suspended'] as const)('shows only relevant actions for %s', (state) => {
  client.setQueryData(adminKeys.projects, [project]);
  client.setQueryData(key, { ...settings, state });
  const html = page();
  expect(html).toContain(project.name);
  expect(html).toContain(t(`fieldPage.${state}`));
  expect(html).toContain(t(`fieldPage.${state}_text`));
  expect(html).toContain('role choices');
  // While protected there is nothing to review until a role is changed.
  expect(html.includes(t('fieldPage.preview'))).toBe(state !== 'protected');
  expect(html.includes(t('fieldRevoke.suspend_now'))).toBe(state === 'protected');
  expect(html).not.toContain('>review<');
});

test('the review names the role it waits for, and says nothing once none is left', () => {
  client.setQueryData(adminKeys.projects, [project]);
  client.setQueryData(key, settings);
  expect(page()).not.toContain('fields-left');
  waiting.mockReturnValue([{ id: 3, name: 'Sales' }]);
  const one = page();
  expect(one).toMatch(/aria-describedby="fields-left"/);
  expect(one.slice(one.indexOf('id="fields-left"'))).toContain('Sales');
  waiting.mockReturnValue([{ id: 3, name: 'Sales' }, { id: 4, name: 'Viewers' }]);
  const two = page();
  expect(two.slice(two.indexOf('id="fields-left"'))).toContain('Sales');
  expect(two).not.toContain('Viewers');
});

test('a page opened by its own save says so beside the protection, and one opened from elsewhere does not', () => {
  client.setQueryData(adminKeys.projects, [project]);
  client.setQueryData(key, { ...settings, state: 'protected' });
  expect(page()).not.toContain(t('fieldPage.saved'));
  const html = page('7', { saved: true });
  expect(html).toMatch(new RegExp(`role="status"[^>]*>${t('fieldPage.saved')}`));
  // The focus lands on the heading, which reads the news with it.
  expect(html).toMatch(/<h2[^>]*aria-describedby="fields-saved"/);
});

test('back preserves choices, edits invalidate review and cancel resets child inputs', () => {
  const decision: Decision = { role_id: 3, mode: 'none' };
  const changed = editFields(initialEdit, { type: 'change', decision });
  const review = editFields(changed, { type: 'preview', draft: { revision: 2, roles: [decision] } });
  expect(review.draft?.roles).toEqual([decision]);
  const back = editFields(review, { type: 'back' });
  expect(back.changes.get(3)).toEqual(decision);
  expect(back.draft).toBeNull();
  expect(back.returned).toBe(true);
  expect(editFields(review, { type: 'change', decision }).draft).toBeNull();
  const reset = editFields(back, { type: 'cancel' });
  expect(reset.changes.size).toBe(0);
  expect(reset.generation).not.toBe(back.generation);
});

test('a role that goes back to what is saved is no longer a change', () => {
  const first = editFields(initialEdit, { type: 'change', decision: { role_id: 3, mode: 'none' } });
  const both = editFields(first, { type: 'change', decision: { role_id: 4, mode: 'none' } });
  const kept = editFields(both, { type: 'keep', id: 3 });
  expect([...kept.changes.keys()]).toEqual([4]);
  expect(first.changes.size).toBe(1);
});

test('a different identity cannot reuse settings', () => {
  client.setQueryData(adminKeys.projects, [project]);
  client.setQueryData(key, settings);
  expect(page()).toContain('role choices');
  client.setQueryData(ME_QUERY_KEY, { ...me, access_revision: 'b' });
  expect(page()).not.toContain('role choices');
});

test('saving refreshes identity and drops dependent data even with an unchanged revision', async () => {
  const check = vi.fn(async () => me);
  await client.fetchQuery({ queryKey: ME_QUERY_KEY, queryFn: check, staleTime: 0 });
  check.mockClear();
  const keys = [adminKeys.projects, adminKeys.roles, WORKSPACE_TREE_KEY, key, ['widgets', 8]];
  for (const queryKey of keys) client.setQueryData(queryKey, 'old');
  await refreshAccess(client, accessKey(me));
  expect(check).toHaveBeenCalledOnce();
  expect(client.getQueryData(ME_QUERY_KEY)).toEqual(me);
  for (const queryKey of keys) expect(client.getQueryData(queryKey)).toBeUndefined();
});

test('a late save callback leaves the next account alone', async () => {
  client.setQueryData(ME_QUERY_KEY, { ...me, id: 2 });
  client.setQueryData(adminKeys.roles, 'new');
  await refreshAccess(client, accessKey(me));
  expect(client.getQueryData(adminKeys.roles)).toBe('new');
});

test.each([true, false])('active settings reload only after a successful check (%s)', async (ok) => {
  const check = vi.fn(async () => me);
  await client.fetchQuery({ queryKey: ME_QUERY_KEY, queryFn: check });
  if (!ok) check.mockRejectedValueOnce(new Error());
  client.setQueryData(key, settings);
  const read = vi.fn(async () => ({ ...settings, revision: 3 }));
  const observer = new QueryObserver(client, { queryKey: key, queryFn: read, staleTime: Infinity });
  const stop = observer.subscribe(() => undefined);
  try {
    await refreshAccess(client, accessKey(me));
    expect(read).toHaveBeenCalledTimes(ok ? 1 : 0);
    expect(client.getQueryData<Settings>(key)?.revision).toBe(ok ? 3 : undefined);
  } finally {
    stop();
  }
});
