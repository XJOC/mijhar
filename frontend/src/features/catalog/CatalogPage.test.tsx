import { IsRestoringProvider, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { Model } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import type { Me, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { catalogQuery, type CatalogContent } from './catalogData';
import { catalogAccess, readCatalogRoute } from './catalogRoute';
import { CatalogPage } from './CatalogPage';

vi.mock('./DerivedQuestions', () => ({
  DerivedQuestions: ({ model, folderId }: { model: Model; folderId: number }) => <p>derived-{model.id}-{folderId}</p>,
}));
vi.mock('./Metrics', () => ({
  Metrics: ({ admin }: { admin: boolean }) => <p>metrics-{String(admin)}</p>,
}));
vi.mock('./ModelEditor', () => ({
  ModelEditor: ({ model }: { model: Model | null }) => <p>editor-{model?.revision ?? 0}</p>,
}));

const author: Me = { id: 4, email: '', name: '', role: 'viewer', access_revision: 'revision' };
const admin: Me = { ...author, role: 'admin' };
const tree: WorkspaceTree = {
  projects: [{ id: 5, name: 'Shipping', path_only: false, can_build: true, folders: [], dashboards: [] }],
  databases: [{ id: 2, name: 'Orders', kind: 'mysql', is_active: true, field_scope: 'all' }],
};
const model: Model = {
  id: 7, question_id: 8, project_id: 2, revision: 4, active: true,
  definition: {
    name: 'Deliveries', grain: 'One delivery', description: 'Daily <b>total</b>', row_stamp: 'hidden-stamp', fields: [],
  },
};

function render(task: string, content?: CatalogContent | null, user = author, status?: number, fromEditor = false) {
  const search = '?project=2&folder=5' + task;
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, user);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  const route = readCatalogRoute(new URLSearchParams(search));
  const access = route && catalogAccess(user, tree, route);
  if (route && access && content !== undefined) {
    const options = catalogQuery(route, access);
    client.setQueryData(options.queryKey, content);
    if (status) client.getQueryCache().find(options)?.setState({ status: 'error', error: new ApiError(status, null) });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <IsRestoringProvider value>
        <MemoryRouter initialEntries={['/catalog' + search]}>
          <Routes>
            <Route element={<Outlet context={fromEditor} />}>
              <Route path="/catalog" element={<CatalogPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </IsRestoringProvider>
    </QueryClientProvider>,
  );
}

test('missing and denied links render the same safe page, including when a refresh masks an earlier result', () => {
  const missing = render('&model=8', null);
  expect(missing).toContain(t('state.not_found'));
  expect(missing).not.toMatch(/Orders|Shipping|Deliveries|hidden/);
  expect(render('&question=8')).toEqual(missing);
  expect(render('&model=0')).toEqual(missing);
  expect(render('&model=7', { kind: 'model', model }, author, 404)).toEqual(missing);
});

test('loading, failure and empty results replace all model details', () => {
  expect(render('')).toContain('aria-busy="true"');
  const failed = render('', { kind: 'list', models: [model] }, author, 503);
  expect(failed).toContain(t('action.retry'));
  expect(failed).not.toMatch(/Shipping|Deliveries/);
  expect(render('', { kind: 'list', models: [] })).toContain('/questions/new?folder=5&amp;database=2');
});

test('an empty catalog reached from a draft offers Back without creating another question', () => {
  const empty = render('', { kind: 'list', models: [] }, author, undefined, true);
  expect(empty).toContain(t('catalogHome.builder') + '</button>');
  expect(empty).not.toContain('/questions/new');
});

test('plain text search choices lead to the requested view only', () => {
  const list = render('&view=metrics', { kind: 'list', models: [model] });
  expect(list).toContain('type="search"');
  expect(list).toContain(t('catalogHome.forMetrics'));
  expect(list).toContain('Daily &lt;b&gt;total&lt;/b&gt;');
  expect(list).toContain('/catalog?project=2&amp;folder=5&amp;model=7&amp;view=metrics');
  expect(list).not.toMatch(/hidden-stamp|editor-|derived-|metrics-false/);
});

test('approved fields show literal descriptions, meaning and units without exposing keys, columns or stamps', () => {
  const definition: Model['definition'] = {
    ...model.definition,
    fields: [{
      key: 'field-key', label: 'Parcels', description: 'Count <b>per shipment</b>', column: 'raw_column',
      data_type: 'int', meaning: 'quantity', unit: 'boxes', stamp: 'field-stamp',
    }],
  };
  const html = render('&model=7', { kind: 'model', model: { ...model, definition } });
  // In sight at once, behind nothing to open.
  expect(html).not.toContain('<details');
  expect(html).toContain('Parcels');
  expect(html).toContain(t('catalogHome.quantity'));
  expect(html).toContain('boxes');
  expect(html).toContain('Count &lt;b&gt;per shipment&lt;/b&gt;');
  expect(html).not.toMatch(/hidden-stamp|field-stamp|field-key|raw_column/);
});

test('only the requested tool mounts, with the authorized destination, review or admin flag', () => {
  const selected = { kind: 'model', model } as const;
  const questions = render('&model=7', selected);
  expect(questions).toContain('derived-7-5');
  expect(questions).not.toMatch(/metrics-false|question=8|editor-/);
  const metrics = render('&model=7&view=metrics', selected);
  expect(metrics).toContain('metrics-false');
  expect(metrics).not.toMatch(/derived-|question=8|editor-/);
  const review = render('&model=7', selected, admin);
  expect(review).toContain('/catalog?project=2&amp;folder=5&amp;question=8');
  const edit = render('&question=8', { kind: 'edit', model, questionId: 8, title: 'Source' }, admin);
  expect(edit).toContain('Source');
  expect(edit).toContain('editor-4');
  expect(edit).not.toMatch(/derived-|metrics-true/);
  const inactive = render('&model=7', { kind: 'model', model: { ...model, active: false } }, admin);
  expect(inactive).not.toMatch(/derived-|metrics-true|editor-/);
  expect(inactive).toContain('question=8');
});
