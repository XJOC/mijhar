import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, Me, Widget, WorkspaceTree } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { DashboardScreen } from './DashboardScreen';
import { dashboardQueryKey } from './useDashboard';
import { widgetRunKey } from './useWidgetRun';

const SALES_SQL = 'SELECT SUM(total) AS sales FROM orders';
const LATEST_SQL = 'SELECT id, total FROM orders ORDER BY id DESC LIMIT 5';

function widget(id: number, title: string, sql: string, chart: Widget['chart_type']): Widget {
  const y = chart === 'kpi' ? ['sales'] : [];
  return { id, dashboard_id: 3, title, chart_type: chart, sql_query: sql, visual_config: { x: null, y, money: [] }, position: id, width: 2, height: 1 };
}

// As the server sends it to an admin: every card carries its SQL.
const dashboard: DashboardView = {
  id: 3,
  folder_id: 1,
  title: 'Sales',
  description: '',
  layout: 'seamed',
  filters: [],
  widgets: [widget(1, 'Total', SALES_SQL, 'kpi'), widget(2, 'Latest', LATEST_SQL, 'table')],
};

const tree: WorkspaceTree = {
  projects: [
    { id: 1, name: 'Shop', slug: 'shop', can_browse_tables: true, folders: [{ id: 1, name: 'Main', dashboards: [{ id: 3, title: 'Sales' }] }] },
  ],
};

const admin: Me = { id: 1, email: 'admin@example.com', name: '', role: 'admin' };

function renderBoard(): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, admin);
  client.setQueryData(dashboardQueryKey(dashboard.id), dashboard);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  client.setQueryData(widgetRunKey(1, {}), { columns: ['sales'], rows: [[1200]], truncated: false });
  client.setQueryData(widgetRunKey(2, {}), { columns: ['id', 'total'], rows: [[7, 40]], truncated: false });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboards/3']}>
        <Routes>
          <Route path="/dashboards/:id" element={<DashboardScreen />} />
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
