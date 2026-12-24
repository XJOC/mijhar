import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, Tab, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { EditTextPage, NewTextPage } from './TextEditorPage';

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
    width: 1,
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

const tabbed: DashboardView = {
  id: 3,
  folder_id: 1,
  title: 'Sales',
  description: '',
  can_build: true,
  lock: null,
  delete_lock: null,
  filters_locked: false,
  filters: [],
  tabs: [OVERVIEW, CITIES],
  widgets: [
    card(1, OVERVIEW, 'kpi', { title: 'الإيرادات' }),
    card(2, OVERVIEW, 'kpi', { title: 'الطلبات' }),
    card(3, OVERVIEW, 'text', { body: '### كيف تُحسب\nتفاصيل', width: 2, height: 2 }),
    card(4, CITIES, 'heading', { body: 'المدن', width: 4 }),
  ],
};

function render(path: string, view: DashboardView = tabbed): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'admin@example.com', name: '', role: 'admin' });
  client.setQueryData(dashboardQueryKey(view.id), view);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/dashboards/:id/cards/new" element={<NewTextPage />} />
          <Route path="/cards/:id/edit" element={<EditTextPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

test('a new text card starts empty in the tab it was opened from, and Save says why it is off', () => {
  const html = render('/dashboards/3/cards/new?kind=text&tab=12');
  expect(text(html)).toContain(t('text_editor.new_text'));
  expect(html).toMatch(/<option value="12" selected="">المدن<\/option>/);
  expect(text(html)).toContain(t('text_editor.note_empty_text'));
  expect(html).toMatch(/<button type="submit"[^>]*disabled=""/);
  expect(text(html)).toContain('0 / 5,000');
});

test('has the toolbar, the kind toggle for a new card, and the marks allowed', () => {
  const html = render('/dashboards/3/cards/new?kind=text');
  for (const label of ['text_editor.tool_heading', 'text_editor.tool_bold', 'text_editor.tool_italic', 'text_editor.tool_link', 'text_editor.tool_bullets', 'text_editor.tool_numbers'] as const) {
    expect(html).toContain(`aria-label="${t(label)}"`);
  }
  expect(html).toContain('<textarea');
  expect(html).toContain(t('text_editor.formats'));
  expect(html).toContain('aria-pressed="true"');
});

test('runs nothing and asks for nothing a query needs: no SQL, no project, no run', () => {
  const html = render('/dashboards/3/cards/new?kind=text');
  const shown = text(html);
  expect(shown).not.toContain(t('editor.run'));
  expect(shown).not.toContain(t('editor.database'));
  expect(shown).not.toContain(t('editor.sql_label'));
  expect(shown).not.toContain(t('widgets.sql'));
  expect(html).not.toContain('SELECT');
});

test('a new heading is one line of up to 120 characters with no toolbar, no size and no kind to change after', () => {
  const html = render('/dashboards/3/cards/new?kind=heading');
  expect(text(html)).toContain(t('text_editor.new_heading'));
  expect(html).not.toContain('<textarea');
  expect(html).not.toContain('role="toolbar"');
  expect(text(html)).toContain('0 / 120');
  expect(text(html)).toContain(t('text_editor.heading_size'));
  expect(text(html)).toContain(t('text_editor.note_empty_heading'));
});

test('an existing text card opens with its text, its size and its tab, and no kind to choose', () => {
  const html = render('/cards/3/edit?dashboard=3');
  expect(text(html)).toContain(t('text_editor.edit_text'));
  expect(html).toContain('### كيف تُحسب');
  expect(html).toMatch(/<option value="11" selected="">نظرة عامة<\/option>/);
  expect(html).not.toContain(`aria-label="${t('text_editor.kind')}"`);
});

test('the writing decides its own direction, and the hint of an empty field reads with the page', () => {
  const area = (html: string) => /<textarea[^>]*>/.exec(html)?.[0];
  expect(area(render('/cards/3/edit?dashboard=3'))).toContain('dir="auto"');
  const empty = area(render('/dashboards/3/cards/new?kind=text'));
  expect(empty).toContain('placeholder=');
  expect(empty).not.toContain('dir=');
});

test('previews the card beside the cards of its row, by title only', () => {
  const html = render('/cards/3/edit?dashboard=3');
  expect(text(html)).toContain(t('text_editor.where_tab').replace('{name}', 'نظرة عامة'));
  expect(text(html)).toContain('الإيرادات و');
  expect(html).not.toContain('SELECT');
});

test('a card that is not a text card is not found here', () => {
  expect(text(render('/cards/1/edit?dashboard=3'))).toContain(t('state.not_found'));
  expect(text(render('/cards/99/edit?dashboard=3'))).toContain(t('state.not_found'));
});
