import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { EditWidgetPage } from './WidgetEditorPage';

const dashboard: DashboardView = {
  id: 3,
  folder_id: 1,
  title: 'Sales',
  description: '',
  layout: 'seamed',
  filters: [],
  widgets: [],
};

const tree: WorkspaceTree = {
  projects: [
    {
      id: 1,
      name: 'Shop',
      slug: 'shop',
      can_browse_tables: true,
      folders: [{ id: 1, name: 'Main', dashboards: [{ id: 3, title: 'Sales' }] }],
    },
  ],
};

function render(path: string): string {
  const client = new QueryClient();
  client.setQueryData(dashboardQueryKey(dashboard.id), dashboard);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/widgets/:id" element={<EditWidgetPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function expectHomeLink(html: string) {
  expect(html).toContain(t('state.not_found'));
  expect(html).not.toContain(t('errors.not_found'));
  expect(html).toContain('href="/"');
}

test('a widget gone from its dashboard links back home without asking for a refresh', () => {
  expectHomeLink(render('/admin/widgets/9?dashboard=3'));
});

test('a widget link without its dashboard links back home', () => {
  expectHomeLink(render('/admin/widgets/9'));
});
