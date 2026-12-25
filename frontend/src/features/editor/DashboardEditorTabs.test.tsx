import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, Tab, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { DashboardEditorPage } from './DashboardEditorPage';

const OVERVIEW: Tab = { id: 11, name: 'نظرة عامة', position: 0 };
const CITIES: Tab = { id: 12, name: 'المدن', position: 1 };

function card(id: number, tab: Tab | null, kind: Widget['chart_type'], extra: Partial<Widget> = {}): Widget {
  const text = kind === 'text' || kind === 'heading';
  return {
    id,
    dashboard_id: 3,
    tab_id: tab?.id ?? null,
    title: text ? '' : `Card ${String(id)}`,
    chart_type: kind,
    sql_query: text ? '' : 'SELECT 1',
    body: text ? 'نص' : null,
    visual_config: { x: null, y: [], money: [] },
    position: id,
    width: 2,
    height: 1,
    col: null,
    row: null,
    project_id: 1,
    ...extra,
  };
}

const tree: WorkspaceTree = {
  projects: [{ id: 2, name: 'Shop', path_only: false, can_build: true, dashboards: [], folders: [{ id: 1, name: 'Main', path_only: false, can_build: true, folders: [], dashboards: [{ id: 3, title: 'Sales', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }] }],
  databases: [{ id: 1, name: 'Shop', kind: 'mysql', is_active: true }],
};

function dashboard(tabs: Tab[], widgets: Widget[]): DashboardView {
  return { id: 3, folder_id: 1, title: 'Sales', description: '', filters: [], tabs, widgets, can_build: true, lock: null, delete_lock: null, filters_locked: false };
}

function render(view: DashboardView, search = ''): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'admin@example.com', name: '', role: 'admin' });
  client.setQueryData(dashboardQueryKey(3), view);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/dashboards/3/edit${search}`]}>
        <Routes>
          <Route path="/dashboards/:id/edit" element={<DashboardEditorPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tabbed = dashboard(
  [OVERVIEW, CITIES],
  [
    card(1, OVERVIEW, 'kpi', { title: 'الإيرادات' }),
    card(2, OVERVIEW, 'text', { body: '### كيف تُحسب\nتفاصيل', width: 18, height: 2 }),
    card(3, CITIES, 'heading', { body: 'المدن', width: 24 }),
    card(4, CITIES, 'table', { title: 'أداء المدن' }),
  ],
);

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

test('a dashboard with tabs shows the tabs and the cards of the open one only', () => {
  const html = render(tabbed, '?tab=11');
  expect(html).toContain(`aria-label="${t('tabs.cards_of').replace('{name}', 'نظرة عامة')}"`);
  expect(html.match(/role="tab"/g)).toHaveLength(2);
  expect(text(html)).toContain('الإيرادات');
  expect(text(html)).toContain('كيف تُحسب');
  expect(text(html)).not.toContain('أداء المدن');
});

test('the address names the tab the editor opens on, as the board does', () => {
  const html = render(tabbed, '?tab=12');
  expect(text(html)).toContain('أداء المدن');
  expect(text(html)).not.toContain('الإيرادات');
});

test('a text card is named by its first line and says its kind; a heading is its own words over the cards it closes', () => {
  const overview = text(render(tabbed, '?tab=11'));
  expect(overview).toMatch(new RegExp(`كيف تُحسب.*${t('widgets.type_text')}`));
  expect(overview).not.toContain('تفاصيل');
  const cities = render(tabbed, '?tab=12');
  expect(cities.indexOf('>المدن</a>')).toBeLessThan(cities.indexOf('<ol class="grid'));
  expect(text(cities)).not.toContain(t('widgets.type_heading'));
});

test('every card has the select that moves it to another tab, naming the card', () => {
  const html = render(tabbed, '?tab=11');
  expect(html).toContain(`aria-label="${t('tabs.card_move_label').replace('{card}', 'الإيرادات')}"`);
  expect(html).toContain(`aria-label="${t('tabs.card_move_label').replace('{card}', 'كيف تُحسب')}"`);
  expect(html.match(/<option value="12">المدن/g)).toHaveLength(2);
});

test('a tab has a menu button naming it, and the strip can add a tab', () => {
  const html = render(tabbed);
  expect(html).toContain(`aria-label="${t('tabs.more').replace('{name}', 'المدن')}"`);
  expect(html).toContain(`aria-label="${t('tabs.add')}"`);
});

test('a dashboard without tabs counts its cards and offers the first tab, with nowhere to move a card', () => {
  const html = render(dashboard([], [card(1, null, 'kpi', { title: 'الإيرادات' })]));
  expect(text(html)).toMatch(new RegExp(`${t('widgets.title')}\\s+1\\s`));
  expect(text(html)).toContain(t('tabs.add'));
  expect(text(html)).toContain(t('widgets.add'));
  expect(html).not.toContain('role="tablist"');
  expect(html).not.toContain(`aria-label="${t('tabs.card_move_label').replace('{card}', 'الإيرادات')}"`);
});

test('an empty tab says where the cards come from, with the one way to add there and nothing to arrange', () => {
  const html = render(dashboard([OVERVIEW, CITIES], [card(1, OVERVIEW, 'kpi')]), '?tab=12');
  expect(html).toContain(t('tabs.empty_title'));
  expect(html).toContain(t('tabs.empty_list'));
  expect(html.split(`${t('widgets.add')}</button>`)).toHaveLength(2);
  expect(html).not.toContain(t('board.arrange'));
});

test('arranging opens on the same tab', () => {
  expect(render(tabbed, '?tab=12')).toContain('href="/dashboards/3?tab=12"');
});
