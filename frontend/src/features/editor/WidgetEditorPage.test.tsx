import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, Project, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { adminKeys } from '../admin/adminQueries';
import { ME_QUERY_KEY } from '../auth/useMe';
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
  can_build: true,
  lock: null,
  delete_lock: null,
  filters_locked: false,
};

const tree: WorkspaceTree = {
  projects: [{ id: 2, name: 'Shop', path_only: false, can_build: true, dashboards: [], folders: [{ id: 1, name: 'Main', path_only: false, can_build: true, folders: [], dashboards: [{ id: 3, title: 'Sales', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }] }],
  databases: [{ id: 1, name: 'Shop', kind: 'mysql', is_active: true }],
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
  col: null,
  row: null,
  project_id: 2,
};

function render(path: string, view: DashboardView = dashboard, list: Project[] = projects): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'admin@example.com', name: '', role: 'admin' });
  client.setQueryData(dashboardQueryKey(view.id), view);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  client.setQueryData(adminKeys.projects, list);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/cards/:id/edit" element={<EditWidgetPage />} />
          <Route path="/dashboards/:id/cards/new" element={<NewWidgetPage />} />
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

test('a new card has nothing to name or save before its table is chosen, only the way back', () => {
  const html = render('/dashboards/3/cards/new');
  expect(html).not.toContain('type="submit"');
  expect(html).toContain('href="/dashboards/3/edit"');
});

test('phone save actions stay in reading order before the settings without covering focused controls', () => {
  const html = render('/cards/9/edit?dashboard=3', { ...dashboard, widgets: [fromAnalytics] });
  const save = html.indexOf('type="submit"');
  expect(save).toBeGreaterThan(0);
  expect(html.indexOf(t('editor.database'))).toBeGreaterThan(save);
  const header = html.slice(html.indexOf('builder-workbench'), save);
  expect(header).not.toMatch(/max-phone:(sticky|fixed|absolute|order-last)/);
  expect(header).toContain('max-phone:min-h-11');
  expect(html).toMatch(/<button type="submit"[^>]*max-phone:min-h-11/);
});

test('returning focus to the name clears the sticky phone top bar', () => {
  const html = render('/dashboards/3/cards/new');
  expect(html).toContain('max-phone:[&amp;_:focus]:scroll-mt-topbar');
  expect(html).not.toContain('max-phone:[&amp;_:focus]:scroll-my-2');
});

test('phone builder lets wide actions and tab lists wrap within the work area', () => {
  const html = render('/dashboards/3/cards/new');
  expect(html).toContain('max-phone:[&amp;_[role=tablist]]:flex-wrap');
  expect(html).toContain('max-phone:[&amp;_button.h-control]:whitespace-normal');
});

test('a widget gone from its dashboard links back home without asking for a refresh', () => {
  expectHomeLink(render('/cards/9/edit?dashboard=3'));
});

test('a widget link without its dashboard links back home', () => {
  expectHomeLink(render('/cards/9/edit'));
});

test('a direct link to a shared metric stops before the SQL editor or a fallback database', () => {
  const metric: Widget = {
    ...fromAnalytics, chart_type: 'kpi', shared_metric: true, project_id: null, sql_query: undefined,
    visual_config: { x: null, y: ['net_sales'], money: [], click: 'off' },
  };
  for (const list of [projects, []]) {
    const html = render('/cards/9/edit?dashboard=3', { ...dashboard, widgets: [metric] }, list);
    expect(html).not.toContain('type="submit"');
    expect(html).not.toContain(t('editor.no_database'));
    expect(html).not.toContain(t('editor.database'));
    expect(html).toContain(t('editorLock.metric'));
    expect(html).toContain('href="/dashboards/3"');
  }
});

/** The database list's options as [label, selected], in the order drawn. */
function databaseOptions(html: string): [string, boolean][] {
  const select = new RegExp(`<label[^>]*>${t('editor.database')}</label><select[^>]*>(.*?)</select>`).exec(html);
  expect(select).not.toBeNull();
  return [...(select?.[1] ?? '').matchAll(/<option value="\d+"( selected="")?>([^<]*)<\/option>/g)].map((match) => [
    match[2] ?? '',
    match[1] !== undefined,
  ]);
}

test('a saved card opens on its own database, and one that is off is marked in the list', () => {
  const html = render('/cards/9/edit?dashboard=3', { ...dashboard, widgets: [fromAnalytics] });
  expect(databaseOptions(html)).toEqual([
    ['Analytics', true],
    [`Archive (${t('projects.inactive')})`, false],
    ['Shop', false],
  ]);
});

test('with no database used before, a new card starts on the first by name', () => {
  // On a MySQL database the builder shows its question first, and the database select sits with the display groups.
  const postgres = projects.map((item) => ({ ...item, kind: 'postgres' as const }));
  const html = render('/dashboards/3/cards/new', dashboard, postgres);
  expect(databaseOptions(html).filter(([, selected]) => selected)).toEqual([['Analytics', true]]);
});

test('with no database added, a new card says to add one first', () => {
  const html = render('/dashboards/3/cards/new', dashboard, []);
  expect(html).toContain(t('editor.no_database'));
  expect(html).toContain('href="/settings/databases"');
});

const CITIES = { id: 12, name: 'Cities', position: 1 };
const OVERVIEW = { id: 11, name: 'Overview', position: 0 };
const tabbed: DashboardView = { ...dashboard, tabs: [OVERVIEW, CITIES], widgets: [{ ...fromAnalytics, tab_id: 12 }] };

test('cancel returns to the tab a saved card sits in', () => {
  expect(render('/cards/9/edit?dashboard=3', tabbed)).toContain('href="/dashboards/3/edit?tab=12"');
});

test('cancel returns to the tab a new card was added to, and to the first tab when the address names none', () => {
  expect(render('/dashboards/3/cards/new?tab=12', tabbed)).toContain('href="/dashboards/3/edit?tab=12"');
  expect(render('/dashboards/3/cards/new', tabbed)).toContain('href="/dashboards/3/edit?tab=11"');
});

test('a dashboard without tabs keeps its plain way back', () => {
  expect(render('/dashboards/3/cards/new')).toContain('href="/dashboards/3/edit"');
});

test('a text card is not opened here, where there is no SQL for it', () => {
  const note = { ...fromAnalytics, id: 10, title: '', chart_type: 'text' as const, sql_query: '', body: 'ملاحظة' };
  expectHomeLink(render('/cards/10/edit?dashboard=3', { ...dashboard, widgets: [note] }));
});

test('a new card on a MySQL project opens in the question builder, asking which table first', () => {
  const html = render('/dashboards/3/cards/new');
  expect(html).toContain(t('builder.pick_table'));
  expect(html).toContain(t('editor.database'));
  expect(html).not.toContain('grid-cols-[320px_minmax(0,1fr)]');
  expect(html).not.toContain(t('editor.sql_label'));
});

test.each(['postgres', 'sqlite'] as const)('a new card on a %s project starts as SQL, with no switch', (kind) => {
  const other = projects.map((item) => ({ ...item, kind }));
  const html = render('/dashboards/3/cards/new', dashboard, other);
  expect(html).not.toContain(t('builder.pick_table'));
  expect(html).not.toContain(t('builder.sql_by_builder'));
  expect(html).toContain(t('editor.sql_label'));
});

test('a saved SQL card stays a SQL card even on a MySQL project', () => {
  const html = render('/cards/9/edit?dashboard=3', { ...dashboard, widgets: [fromAnalytics] });
  expect(html).not.toContain(t('builder.pick_table'));
});

test('a saved builder card opens in the builder, with the SQL block its question writes', () => {
  const builderCard: Widget = {
    ...fromAnalytics,
    builder: { version: 1, table: 'orders', joins: [], computed: [], conditions: [], measures: [], breakdowns: [], columns: [], sort: [], limit: null },
  };
  const html = render('/cards/9/edit?dashboard=3', { ...dashboard, widgets: [builderCard] });
  expect(html).toContain(t('builder.sql_by_builder'));
  expect(html).not.toContain(t('editor.sql_label'));
});
