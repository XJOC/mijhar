// A dashboard's own screens around a card that places a saved question.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { DashboardView, Me, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { DashboardEditorPage } from './DashboardEditorPage';
import { EditWidgetPage } from './WidgetEditorPage';

const person: Me = { id: 2, email: 'b@example.com', name: '', role: 'viewer' };

const card: Widget = {
  id: 9,
  dashboard_id: 3,
  tab_id: null,
  title: 'Orders',
  chart_type: 'table',
  body: null,
  visual_config: { x: null, y: [], money: [] },
  position: 0,
  width: 2,
  height: 2,
  col: null,
  row: null,
  // A database they do not use, which a saved question's card does not hold against them.
  project_id: 2,
  question: { id: 7, open: true },
};

function board(open: boolean): DashboardView {
  return { id: 3, folder_id: 1, title: 'Sales', description: '', filters: [], tabs: [], widgets: [{ ...card, question: { id: 7, open } }], can_build: true, lock: null, delete_lock: null, filters_locked: false };
}

const tree: WorkspaceTree = {
  projects: [{ id: 1, name: 'Main', path_only: false, can_build: true, folders: [], dashboards: [{ id: 3, title: 'Sales', card_count: 1, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }],
  databases: [{ id: 1, name: 'Shop', kind: 'mysql', is_active: true }],
};

function render(path: string, open: boolean): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, person);
  client.setQueryData(dashboardQueryKey(3), board(open));
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/cards/:id/edit" element={<EditWidgetPage />} />
          <Route path="/dashboards/:id/edit" element={<DashboardEditorPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('a saved question’s card', () => {
  it('leaves the card editor for the question, or says why it cannot', () => {
    // Moving on draws nothing here; the card editor must not draw either.
    expect(render('/cards/9/edit?dashboard=3', true)).not.toContain(t('editor.settings'));
    const hidden = render('/cards/9/edit?dashboard=3', false);
    expect(hidden).toContain(t('question.card_hidden'));
    expect(hidden).not.toContain(t('editor.settings'));
  });

  it('is listed as a saved question that leads to its page', () => {
    const html = render('/dashboards/3/edit', true);
    expect(html).toContain('href="/questions/7"');
    expect(html).toContain(t('question.saved'));
    expect(html).not.toContain('/cards/9/edit');
    expect(html).not.toContain(t('build.other_database'));
  });

  it('is a name alone for who does not see its folder', () => {
    const html = render('/dashboards/3/edit', false);
    expect(html).not.toContain('href="/questions/7"');
    expect(html).toContain('Orders');
  });
});
