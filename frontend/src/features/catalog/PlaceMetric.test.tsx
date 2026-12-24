import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { Metric, Model } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { accessKey, trackAccess } from '../../api/session';
import type { DashboardFilter, DashboardView, WorkspaceFolder, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { dashboardQueryKey, peekQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { PlaceFields, PlaceImpact, PlaceMetric } from './PlaceMetric';
import {
  placementBoards, placementFailure, placementPath, placementQuery, placementTarget, preparePlacement, refreshPlacement, submitPlacement,
} from './placeDraft';

const model: Model = {
  id: 7, question_id: 6, project_id: 2, active: true, revision: 1,
  definition: {
    name: 'Sales', description: '', grain: 'Day', row_stamp: 'hidden-stamp',
    fields: [
      { key: 'd', label: 'يوم البيع', meaning: 'date', data_type: 'date', column: 'raw_day', stamp: 'hidden-stamp', description: '' },
      { key: 'b', label: 'اسم الفرع', meaning: 'dimension', data_type: 'varchar', column: 'raw_branch', stamp: '', description: '' },
      { key: 'x', label: 'Gross', meaning: 'money', unit: 'riyal', data_type: 'int', column: 'gross', stamp: '', description: '' },
      { key: 'y', label: 'Returns', meaning: 'money', unit: 'riyal', data_type: 'int', column: 'refund', stamp: '', description: '' },
    ],
  },
};
const metric: Metric = { id: 8, model_id: 7, revision: 4, name: 'صافي المبيعات', formula: { unit: 'riyal', gross: 'x', returns: 'y' } };
const source = { id: 2, kind: 'mysql' as const, name: 'Source', is_active: true, builder_only: true };
const me = { id: 3, email: '', name: '', role: 'viewer' as const, access_revision: 'one' };
const choice = { protectedSource: false, id: 11, folderId: 5, title: 'لوحة الفروع', path: 'Operations' };
const entry = { id: choice.id, title: choice.title, favorite: false, outline: [], updated_at: '', card_count: 0 };
const folder: WorkspaceFolder = { id: 5, name: choice.path, can_build: true, path_only: false, dashboards: [entry], folders: [] };
const tree: WorkspaceTree = {
  databases: [source],
  projects: [
    folder,
    { ...folder, id: 6, name: 'Hidden folder', can_build: false, dashboards: [{ ...entry, id: 12, title: 'Hidden board' }] },
    { ...folder, id: 7, name: 'Path only', path_only: true, dashboards: [{ ...entry, id: 13, title: 'Private' }] },
  ],
};

function render(data?: WorkspaceTree, failed = false, active = true) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 240_000 } } });
  client.setQueryData(ME_QUERY_KEY, me);
  if (data) client.setQueryData(WORKSPACE_TREE_KEY, data);
  if (failed) client.getQueryCache().find({ queryKey: WORKSPACE_TREE_KEY })?.setState({ status: 'error', error: new Error('secret') });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PlaceMetric model={{ ...model, active }} metric={metric} folderId={5} onCancel={() => undefined} onDone={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('offers only buildable dashboards without disclosing hidden names or counts', () => {
  const html = render(tree);
  expect(html).toContain(choice.title);
  expect(html).toBe(render({ ...tree, projects: [folder] }));
  expect(placementBoards(me, tree, 5, model, metric)).toEqual([choice]);
  expect(placementBoards(me, tree, 6, model, metric)).toBeNull();
  expect(placementBoards(me, tree, 5, model, { ...metric, model_id: 3 })).toBeNull();
});

test('hides cached choices and the metric on denied or failed reads and model withdrawal', () => {
  const failed = render(tree, true);
  expect(failed).toContain(t('action.retry'));
  expect(failed).not.toContain('secret');
  for (const html of [failed, render(tree, false, false), render({ ...tree, databases: [{ ...source, field_scope: 'selected' }] })]) {
    expect(html).not.toContain(choice.title);
    expect(html).not.toContain(metric.name);
    expect(html).not.toContain('type="submit"');
  }
  expect(render()).toContain('aria-busy="true"');
  expect(render({ ...tree, projects: [{ ...folder, dashboards: [] }] })).toContain(t('placementUi.empty'));
});

const start: DashboardFilter = { name: 'from_date', label: 'البداية', kind: 'date', multiple: false, allowed_values: [], range_to: 'to_date' };
const end: DashboardFilter = { name: 'to_date', label: 'النهاية', kind: 'date', multiple: false, allowed_values: [] };
const view: DashboardView = {
  id: 11, folder_id: 5, title: choice.title, description: 'hidden-note', filters: [start, end],
  tabs: [{ id: 1, name: 'Summary', position: 0 }, { id: 2, name: 'المبيعات اليومية', position: 1 }],
  can_build: true, lock: null, delete_lock: null, filters_locked: false, widgets: [],
};
const draft = { tabId: 2, title: ' صافي الرياض ', dateKey: 'd', branchKey: 'b', branch: ' الرياض ' };

function target(overrides: Partial<DashboardView> = {}) {
  const board = placementTarget(choice, { ...view, ...overrides });
  if (!board || board === 'shared') throw new Error('Expected an eligible dashboard');
  return board;
}

test('rejects a late reply for another dashboard, a moved dashboard or lost access', () => {
  const changes: Partial<DashboardView>[] = [{ id: 13 }, { folder_id: 6 }, { can_build: false }];
  for (const change of changes) {
    expect(placementTarget(choice, { ...view, ...change })).toBeNull();
    // A board that is no longer theirs is not described, even by what stands on it.
    expect(placementTarget(choice, { ...view, ...change, lock: 'public_link' })).toBeNull();
  }
  expect(JSON.stringify(target())).not.toContain('hidden-note');
});

test('a board with a link, an alert or a report is refused by name and never described', () => {
  const changes: Partial<DashboardView>[] = [{ lock: 'public_link' }, { delete_lock: 'alerts' }, { delete_lock: 'schedules' }];
  for (const change of changes) expect(placementTarget(choice, { ...view, ...change })).toBe('shared');
});

test('only a refusal another board or another attempt can pass keeps the form open', () => {
  const failure = (status: number, code: string) => placementFailure(new ApiError(status, code));
  expect(placementFailure(null)).toBeNull();
  expect(failure(409, 'board_shared')).toEqual({ stay: true, message: 'errors.board_shared' });
  for (const lost of [new TypeError('Failed to fetch'), new ApiError(503, 'server_busy')]) {
    expect(placementFailure(lost)).toEqual({ stay: true, message: 'placementUi.saveError' });
  }
  for (const [status, code] of [[409, 'conflict'], [422, 'invalid_input']] as const) {
    expect(failure(status, code)).toEqual({ stay: false, message: 'placementUi.changed' });
  }
  for (const [status, code] of [[401, 'unauthenticated'], [403, 'forbidden'], [403, 'edit_locked'], [404, 'not_found'], [410, 'gone']] as const) {
    expect(failure(status, code)).toEqual({ stay: false, message: 'placementUi.unavailable' });
  }
});

test('sends the approved reference, selected tab and exact scope shown before adding the card', () => {
  const board = target();
  const body = preparePlacement(board, model, metric, draft);
  expect(body).toEqual({
    metric_id: 8, revision: 4, dashboard_id: 11, tab_id: 2, title: 'صافي الرياض',
    bindings: { branch_field: 'b', branch_value: 'الرياض', date_field: 'd', from: 'from_date', to: 'to_date' },
  });
  if (!body) throw new Error('Missing placement');
  const html = renderToStaticMarkup(<PlaceImpact board={board} model={model} body={body} />);
  for (const word of [choice.title, 'المبيعات اليومية', 'يوم البيع', 'اسم الفرع', 'الرياض', t('placementUi.visibility'), 'role="status"']) {
    expect(html).toContain(word);
  }
  expect(html).not.toMatch(/raw_|hidden-stamp|from_date|to_date|Gross/);
  expect(placementPath(board, body, 21)).toBe('/dashboards/11?tab=2&card=21');
});

test('adds a card to an untabbed board without inventing scope or overwriting a card filter', () => {
  const board = target({ tabs: [], filters: [{ ...end, name: 'card', kind: 'number' }] });
  const body = preparePlacement(board, model, metric, { title: metric.name, dateKey: '', branchKey: '', branch: '' });
  expect(body).toStrictEqual({ metric_id: 8, revision: 4, dashboard_id: 11, title: metric.name, bindings: {} });
  if (!body) throw new Error('Missing placement');
  const html = renderToStaticMarkup(<PlaceImpact board={board} model={model} body={body} />);
  expect(html).toContain(t('placementUi.allBranches'));
  expect(html).toContain(t('period.all_time'));
  expect(placementPath(board, body, 21)).toBe('/dashboards/11');
});

test('never silently widens an invalid or incomplete selection', () => {
  for (const change of [{ tabId: 3 }, { title: '  ' }, { dateKey: 'x' }, { branchKey: 'd' }, { branch: ' ' }, { branchKey: '' }]) {
    expect(preparePlacement(target(), model, metric, { ...draft, ...change })).toBeNull();
  }
  for (const filters of [[start], [start, { ...end, multiple: true }], [{ ...start, range_to: 'changed' }, end]]) {
    expect(preparePlacement(target({ filters }), model, metric, draft)).toBeNull();
  }
});

test('date and branch restrictions are independent and exact integer values stay strings', () => {
  const onlyPeriod = preparePlacement(target(), model, metric, { ...draft, branchKey: '', branch: '' });
  expect(onlyPeriod?.bindings).toStrictEqual({ date_field: 'd', from: 'from_date', to: 'to_date' });
  const numberModel = {
    ...model, definition: {
      ...model.definition, fields: model.definition.fields.map(field => field.key === 'b' ? { ...field, data_type: 'bigint' } : field),
    },
  };
  const forBranch = (branch: string) => preparePlacement(target({ filters: [] }), numberModel, metric, { ...draft, dateKey: '', branch });
  for (const branch of ['0', '-9223372036854775808', '9223372036854775807']) {
    expect(forBranch(branch)?.bindings).toStrictEqual({ branch_field: 'b', branch_value: branch });
  }
  for (const branch of ['9223372036854775808', '3.4', 'NaN', '1e3']) expect(forBranch(branch)).toBeNull();
  expect(preparePlacement(target(), model, metric, { ...draft, title: 'a'.repeat(121) })).toBeNull();
  expect(preparePlacement(target(), model, metric, { ...draft, branch: 'a'.repeat(501) })).toBeNull();
});

test('only valid controls appear, with a visible scope and no second submission while saving', () => {
  const fields = (board: ReturnType<typeof target>, busy = false, failure?: 'errors.board_shared') => renderToStaticMarkup(
    <PlaceFields model={model} metric={metric} board={board} busy={busy} failure={failure}
      onCancel={() => undefined} submit={() => undefined} />,
  );
  const html = fields(target());
  expect(html).toContain(t('tabs.card_tab'));
  expect(html).toContain('يوم البيع');
  expect(html).toContain('اسم الفرع');
  expect(html).not.toMatch(/Gross|Returns|hidden-stamp|raw_/);
  expect(html).not.toContain(t('placementUi.value'));
  expect(html).toContain(t('placementUi.visibility'));
  expect(html.indexOf(t('placementUi.visibility'))).toBeLessThan(html.indexOf(t('placementUi.submit')));
  const simple = fields(target({ tabs: [], filters: [] }));
  expect(simple).not.toContain(t('tabs.card_tab'));
  expect(simple).not.toContain('يوم البيع');
  expect(simple).toContain(t('placementUi.noPeriod'));
  const pending = fields(target(), true);
  expect(pending).toMatch(/<fieldset[^>]*disabled=""/);
  expect(pending).toMatch(/<button type="submit"[^>]*disabled=""/);
  // The reason stands beside the button that was pressed, and what was chosen stays.
  const refused = fields(target(), false, 'errors.board_shared');
  expect(refused).toContain(`<p role="alert" class="text-down">${t('errors.board_shared')}</p>`);
  expect(refused).toContain('يوم البيع');
  expect(refused).toContain(t('action.retry'));
  expect(html).not.toContain('role="alert"');
});

test('does not reveal a protected source through a linked filter', () => {
  const linked: DashboardFilter = { ...end, kind: 'text', name: 'city', depends_on: 'region' };
  expect(placementTarget({ ...choice, protectedSource: true }, { ...view, filters: [linked] })).toBeNull();
  expect(preparePlacement(target({ filters: [start, { ...end, depends_on: 'bad' }] }), model, metric, draft)).toBeNull();
});

test('a late peek cannot put any dashboard details back after access changes and changes back', async () => {
  const client = new QueryClient();
  trackAccess(client);
  client.setQueryData(ME_QUERY_KEY, me);
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json(view));
  vi.stubGlobal('fetch', fetch);
  try {
    const query = placementQuery(choice, accessKey(me));
    const pending = client.fetchQuery(query);
    client.setQueryData(ME_QUERY_KEY, { ...me, access_revision: 'next' });
    client.setQueryData(ME_QUERY_KEY, me);
    await expect(pending).rejects.toBeDefined();
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/dashboards/11?peek=1');
    expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(client.getQueryData(query.queryKey)).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    client.clear();
  }
});

test('successful placement drops every old view of the target and marks its workspace entry stale', () => {
  const client = new QueryClient();
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  client.setQueryData(dashboardQueryKey(11), { ...view, widgets: [{ id: 27 }] });
  client.setQueryData(peekQueryKey(11), view);
  client.setQueryData(['widgets', 27], 'old');
  client.setQueryData(dashboardQueryKey(42), 'other');
  refreshPlacement(client, 11);
  expect(client.getQueryData(dashboardQueryKey(11))).toBeUndefined();
  expect(client.getQueryData(peekQueryKey(11))).toBeUndefined();
  expect(client.getQueryData(['widgets', 27])).toBeUndefined();
  expect(client.getQueryData(dashboardQueryKey(42))).toBe('other');
  expect(client.getQueryState(WORKSPACE_TREE_KEY)?.isInvalidated).toBe(true);
  client.clear();
});

test('a denied placement clears prior names and content without sending a query, stamp or formula', async () => {
  const body = preparePlacement(target(), model, metric, draft);
  if (!body) throw new Error('Missing placement');
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  client.setQueryData(dashboardQueryKey(view.id), view);
  client.setQueryData(['catalog', 'home', 'cached'], model);
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ code: 'not_found' }, { status: 404 }));
  vi.stubGlobal('fetch', fetch);
  try {
    await expect(submitPlacement(client, accessKey(me), body)).rejects.toMatchObject({ status: 404 });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/catalog/place');
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify(body) });
    expect(client.getQueryData(WORKSPACE_TREE_KEY)).toBeUndefined();
    expect(client.getQueryData(dashboardQueryKey(view.id))).toBeUndefined();
    expect(client.getQueryData(['catalog', 'home', 'cached'])).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    client.clear();
  }
});

test('a previous generation can neither open a dashboard nor clear a newer session on failure', async () => {
  const body = preparePlacement(target(), model, metric, draft);
  if (!body) throw new Error('Missing placement');
  const client = new QueryClient();
  trackAccess(client);
  client.setQueryData(ME_QUERY_KEY, me);
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ widget_id: 42 }, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ code: 'forbidden' }, { status: 403 }));
  vi.stubGlobal('fetch', fetch);
  try {
    for (let i = 0; i < 2; i++) {
      const pending = submitPlacement(client, accessKey(me), body);
      client.setQueryData(ME_QUERY_KEY, { ...me, access_revision: 'next' });
      client.setQueryData(ME_QUERY_KEY, me);
      client.setQueryData(WORKSPACE_TREE_KEY, tree);
      await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
      expect(client.getQueryData(WORKSPACE_TREE_KEY)).toEqual(tree);
    }
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    client.clear();
  }
});

test('a dashboard withdrawn during selection cannot reappear from a cached list or dashboard peek', async () => {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  client.setQueryData(peekQueryKey(view.id), view);
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ code: 'not_found' }, { status: 404 }));
  vi.stubGlobal('fetch', fetch);
  try {
    const query = placementQuery(choice, accessKey(me));
    await expect(client.fetchQuery(query)).rejects.toMatchObject({ status: 404 });
    expect(client.getQueryData(WORKSPACE_TREE_KEY)).toBeUndefined();
    expect(client.getQueryData(peekQueryKey(view.id))).toBeUndefined();
    expect(client.getQueryData(query.queryKey)).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    client.clear();
  }
});

test('the fresh destination and the creation response supply the return path without names or values', async () => {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, me);
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json(view))
    .mockResolvedValueOnce(Response.json({ widget_id: 99 }, { status: 201 }));
  vi.stubGlobal('fetch', fetch);
  try {
    const board = await client.fetchQuery(placementQuery(choice, accessKey(me)));
    if (!board || board === 'shared') throw new Error('Missing dashboard');
    const body = preparePlacement(board, model, metric, draft);
    if (!body) throw new Error('Missing placement');
    const result = await submitPlacement(client, accessKey(me), body);
    expect(placementPath(board, body, result.widget_id)).toBe('/dashboards/11?tab=2&card=99');
    expect(fetch.mock.calls.map(call => call[0])).toEqual(['/api/v1/dashboards/11?peek=1', '/api/v1/catalog/place']);
  } finally {
    vi.unstubAllGlobals();
    client.clear();
  }
});
