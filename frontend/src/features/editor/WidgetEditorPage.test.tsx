import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, Project, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { adminKeys } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { EditWidgetPage, NewWidgetPage } from './WidgetEditorPage';

const dashboard: DashboardView = {
  id: 3,
  folder_id: 1,
  title: 'Sales',
  description: '',
  filters: [],
  tabs: [],
  widgets: [],
};

const tree: WorkspaceTree = {
  projects: [
    {
      id: 1,
      name: 'Shop',
      slug: 'shop',
      can_browse_tables: true,
      folders: [{ id: 1, name: 'Main', dashboards: [{ id: 3, title: 'Sales', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }],
    },
  ],
};

function project(id: number, name: string, isActive: boolean): Project {
  return {
    id,
    name,
    slug: name.toLowerCase(),
    kind: 'mysql',
    env_url_key: `${name.toUpperCase()}_DB_URL`,
    connection: null,
    db_name: name.toLowerCase(),
    max_connections: 3,
    max_rows: 5000,
    max_bytes: 8388608,
    query_timeout_ms: 10000,
    is_active: isActive,
  };
}

const projects = [project(2, 'Analytics', true), project(3, 'Archive', false), project(1, 'Shop', true)];

const fromAnalytics: Widget = {
  id: 9,
  dashboard_id: 3,
  tab_id: null,
  title: 'Visits',
  chart_type: 'table',
  body: null,
  sql_query: 'SELECT 1',
  visual_config: { x: null, y: [], money: [] },
  position: 0,
  width: 2,
  height: 2,
  project_id: 2,
};

function render(path: string, view: DashboardView = dashboard, list: Project[] = projects): string {
  const client = new QueryClient();
  client.setQueryData(dashboardQueryKey(view.id), view);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  client.setQueryData(adminKeys.projects, list);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/widgets/:id" element={<EditWidgetPage />} />
          <Route path="/admin/dashboards/:id/widgets/new" element={<NewWidgetPage />} />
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

/** The project list's options as [label, selected], in the order drawn. */
function projectOptions(html: string): [string, boolean][] {
  const select = new RegExp(`<label[^>]*>${t('editor.project')}</label><select[^>]*>(.*?)</select>`).exec(html);
  expect(select).not.toBeNull();
  return [...(select?.[1] ?? '').matchAll(/<option value="\d+"( selected="")?>([^<]*)<\/option>/g)].map((match) => [
    match[2] ?? '',
    match[1] !== undefined,
  ]);
}

test('a saved card opens on its own project, and an inactive project is marked in the list', () => {
  const html = render('/admin/widgets/9?dashboard=3', { ...dashboard, widgets: [fromAnalytics] });
  expect(projectOptions(html)).toEqual([
    ['Analytics', true],
    [`Archive (${t('projects.inactive')})`, false],
    ['Shop', false],
  ]);
});

test("a new card starts on the dashboard's project", () => {
  // On a MySQL project the builder shows its question first, and the project select sits with the display groups.
  const postgres = projects.map((item) => ({ ...item, kind: 'postgres' as const }));
  const html = render('/admin/dashboards/3/widgets/new', dashboard, postgres);
  expect(projectOptions(html).filter(([, selected]) => selected)).toEqual([['Shop', true]]);
});

const CITIES = { id: 12, name: 'Cities', position: 1 };
const OVERVIEW = { id: 11, name: 'Overview', position: 0 };
const tabbed: DashboardView = { ...dashboard, tabs: [OVERVIEW, CITIES], widgets: [{ ...fromAnalytics, tab_id: 12 }] };

test('cancel returns to the tab a saved card sits in', () => {
  expect(render('/admin/widgets/9?dashboard=3', tabbed)).toContain('href="/admin/dashboards/3?tab=12"');
});

test('cancel returns to the tab a new card was added to, and to the first tab when the address names none', () => {
  expect(render('/admin/dashboards/3/widgets/new?tab=12', tabbed)).toContain('href="/admin/dashboards/3?tab=12"');
  expect(render('/admin/dashboards/3/widgets/new', tabbed)).toContain('href="/admin/dashboards/3?tab=11"');
});

test('a dashboard without tabs keeps its plain way back', () => {
  expect(render('/admin/dashboards/3/widgets/new')).toContain('href="/admin/dashboards/3"');
});

test('a text card is not opened here, where there is no SQL for it', () => {
  const note = { ...fromAnalytics, id: 10, title: '', chart_type: 'text' as const, sql_query: '', body: 'ملاحظة' };
  expectHomeLink(render('/admin/widgets/10?dashboard=3', { ...dashboard, widgets: [note] }));
});

test('a new card on a MySQL project opens in the question builder, with its switch and its first step', () => {
  const html = render('/admin/dashboards/3/widgets/new');
  expect(html).toContain(t('builder.side_question'));
  expect(html).toContain(t('builder.side_display'));
  expect(html).toContain(t('builder.sql_by_builder'));
});

test('a new card on any other kind of project starts as SQL, with no switch', () => {
  const postgres = projects.map((item) => ({ ...item, kind: 'postgres' as const }));
  const html = render('/admin/dashboards/3/widgets/new', dashboard, postgres);
  expect(html).not.toContain(t('builder.side_question'));
  expect(html).not.toContain(t('builder.sql_by_builder'));
  expect(html).toContain(t('editor.sql_label'));
});

test('a saved SQL card stays a SQL card even on a MySQL project', () => {
  const html = render('/admin/widgets/9?dashboard=3', { ...dashboard, widgets: [fromAnalytics] });
  expect(html).not.toContain(t('builder.side_question'));
});

test('a saved builder card opens in the builder, with the SQL block its question writes', () => {
  const builderCard: Widget = {
    ...fromAnalytics,
    builder: { version: 1, table: 'orders', joins: [], computed: [], conditions: [], measures: [], breakdowns: [], columns: [], sort: [], limit: null },
  };
  const html = render('/admin/widgets/9?dashboard=3', { ...dashboard, widgets: [builderCard] });
  expect(html).toContain(t('builder.side_question'));
  expect(html).toContain(t('builder.sql_by_builder'));
});
