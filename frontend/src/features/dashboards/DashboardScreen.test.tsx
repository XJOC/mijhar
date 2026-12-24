import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, Me, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { DashboardPage } from './DashboardPage';
import { DashboardScreen } from './DashboardScreen';
import { dashboardQueryKey } from './useDashboard';
import { widgetRunKey } from './useWidgetRun';

const SALES_SQL = 'SELECT SUM(total) AS sales FROM orders';
const LATEST_SQL = 'SELECT id, total FROM orders ORDER BY id DESC LIMIT 5';

function widget(id: number, title: string, chart: Widget['chart_type'], sql: string | null): Widget {
  const y = chart === 'kpi' ? ['sales'] : [];
  const card: Widget = { id, dashboard_id: 3, tab_id: null, title, chart_type: chart, body: null, visual_config: { x: null, y, money: [] }, position: id, width: 2, height: 1, col: null, row: null, project_id: 1 };
  return sql === null ? card : { ...card, sql_query: sql };
}

/** The dashboard as the server sends it: every card carries its SQL for an admin, and none for anyone else. */
function dashboardFor(me: Me): DashboardView {
  const admin = me.role === 'admin';
  return {
    id: 3,
    folder_id: 1,
    title: 'Sales',
    description: '',
    filters: [],
    tabs: [],
    widgets: [widget(1, 'Total', 'kpi', admin ? SALES_SQL : null), widget(2, 'Latest', 'table', admin ? LATEST_SQL : null)],
    can_build: admin,
    lock: null,
    delete_lock: null,
    filters_locked: false,
  };
}

const tree: WorkspaceTree = {
  projects: [{ id: 2, name: 'Shop', path_only: false, can_build: true, dashboards: [], folders: [{ id: 1, name: 'Main', path_only: false, can_build: true, folders: [], dashboards: [{ id: 3, title: 'Sales', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }] }],
  databases: [{ id: 1, name: 'Shop', kind: 'mysql', is_active: true }],
};

const admin: Me = { id: 1, email: 'admin@example.com', name: '', role: 'admin' };
const viewer: Me = { id: 2, email: 'viewer@example.com', name: '', role: 'viewer' };

function renderBoard(me: Me = admin, dashboard: DashboardView = dashboardFor(me)): string {
  const client = new QueryClient();
  client.setQueryData(['dashboard-screen'], () => DashboardScreen);
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(dashboardQueryKey(3), dashboard);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  client.setQueryData(widgetRunKey(1, {}), { columns: ['sales'], rows: [[1200]], truncated: false });
  client.setQueryData(widgetRunKey(2, {}), { columns: ['id', 'total'], rows: [[7, 40]], truncated: false });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboards/3']}>
        <Routes>
          <Route path="/dashboards/:id" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** What a reader sees: the page's text without its markup. */
function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

test('an admin sees the board with no column beside it and no SQL anywhere on the page', () => {
  const html = renderBoard();
  expect(html).toContain('Total');
  expect(html).toContain('Latest');
  expect(html).not.toContain('<aside');
  const shown = text(html);
  expect(shown).not.toContain('SELECT');
  expect(shown).not.toContain('FROM orders');
});

test('no card is selected: no selection mark and nothing to click on the cell itself', () => {
  const html = renderBoard();
  expect(html).not.toContain('data-selected');
  expect(html).not.toContain('cursor-pointer');
});

test('an admin can open each card in the editor; a viewer cannot', () => {
  const html = renderBoard();
  expect(html).toContain('href="/cards/1/edit?dashboard=3"');
  expect(html).toContain('href="/cards/2/edit?dashboard=3"');
  expect(renderBoard(viewer)).not.toContain('/cards/');
});

test('an arranged board puts each card in its saved cell above 760px; an unarranged one is drawn as before', () => {
  expect(renderBoard()).not.toContain('--card-col');
  const arranged = dashboardFor(admin);
  arranged.widgets = arranged.widgets.map((card, index) => ({ ...card, col: 3 - index * 2, row: index + 1 }));
  const html = renderBoard(admin, arranged);
  expect(html).toContain('--card-col:3;--card-row:1');
  expect(html).toContain('--card-col:1;--card-row:2');
  expect(html).toContain('phone:col-start-(--card-col)');
});

test('the first render registers the dashboard definition while its screen is still loading', () => {
  const client = new QueryClient();
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboards/3']}>
        <Routes>
          <Route path="/dashboards/:id" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toContain('aria-busy="true"');
  expect(client.getQueryState(['dashboard-screen'])?.status).toBe('pending');
  expect(client.getQueryState(dashboardQueryKey(3))?.status).toBe('pending');
});

test('a board with no cards offers the first one to whoever builds here, and only says so to a viewer', () => {
  const built = renderBoard(admin, { ...dashboardFor(admin), widgets: [] });
  const viewed = renderBoard(viewer, { ...dashboardFor(viewer), widgets: [] });
  for (const html of [built, viewed]) {
    expect(html).toContain(t('dashboard.no_widgets'));
  }
  expect(built).toContain(t('dashboard.no_widgets_build'));
  // The header's own button, and the one in the middle of the page.
  expect(text(built).split(t('board.add_card'))).toHaveLength(3);
  expect(viewed).toContain(t('dashboard.no_widgets_viewer'));
  expect(viewed).not.toContain(t('board.add_card'));
});
