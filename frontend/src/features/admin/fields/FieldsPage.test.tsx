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

vi.mock('./RoleDecisions', () => ({
  RoleDecisions: () => <div>role choices</div>,
  makeDraft: () => null,
}));
vi.mock('./ImpactReview', () => ({ ImpactReview: () => <div>review</div> }));
vi.mock('./LocalRevoke', () => ({ LocalRevoke: () => <div>remove grant</div> }));
vi.mock('./SuspendSource', () => ({ SuspendSource: () => <div>suspend source</div> }));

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

afterEach(() => client.clear());

function page(id = '7') {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/settings/databases/' + id + '/fields']}>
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
  expect(page()).toContain('suspend source');
  expect(page()).not.toContain(t('fieldPage.preview'));
});

test.each(['legacy', 'protected', 'suspended'] as const)('shows only relevant actions for %s', (state) => {
  client.setQueryData(adminKeys.projects, [project]);
  client.setQueryData(key, { ...settings, state });
  const html = page();
  expect(html).toContain(project.name);
  expect(html).toContain(t(`fieldPage.${state}`));
  expect(html).toContain('role choices');
  expect(html).toContain(t('fieldPage.preview'));
  expect(html.includes('remove grant')).toBe(state !== 'legacy');
  expect(html.includes('suspend source')).toBe(state === 'protected');
  expect(html).not.toContain('>review<');
});

test('back preserves choices, edits invalidate review and cancel resets child inputs', () => {
  const decision: Decision = { role_id: 3, mode: 'none' };
  const changed = editFields(initialEdit, { type: 'change', decision });
  const review = editFields(changed, { type: 'preview', draft: { revision: 2, roles: [decision] } });
  expect(review.draft?.roles).toEqual([decision]);
  const back = editFields(review, { type: 'back' });
  expect(back.changes.get(3)).toEqual(decision);
  expect(back.draft).toBeNull();
  expect(editFields(review, { type: 'change', decision }).draft).toBeNull();
  const reset = editFields(back, { type: 'cancel' });
  expect(reset.changes.size).toBe(0);
  expect(reset.generation).not.toBe(back.generation);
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
