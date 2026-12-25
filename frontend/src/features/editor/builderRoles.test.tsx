import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, test } from 'vitest';

import type { DashboardFilter, DashboardView, Me, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { toDashboardUpdate } from '../admin/dashboards/dashboardInput';
import { contractDef } from '../builder/testDefs';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { DashboardEditorPage } from './DashboardEditorPage';
import { FilterPanel } from './FiltersSection';
import { holdDrafts, toDrafts, toFiltersUpdate, validateFilterNames, validateValuesSource } from './filterInput';
import { toPreviewBody } from './previewInput';
import { NONE, useFilterDrafts } from './useFilterDrafts';
import { EditWidgetPage } from './WidgetEditorPage';

// Someone who is not an admin writes SQL on the databases their role uses, and on no other.

const person: Me = { id: 2, email: 'b@example.com', name: '', role: 'viewer' };

const question: Widget = {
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
  project_id: 1,
  builder: contractDef(),
};
const sqlCard: Widget = { ...question, id: 10, title: 'By hand', builder: null, sql_query: 'SELECT city FROM orders', rows_sql: null };
// A card on database 2, which they do not use: no SQL of it is sent.
const elsewhere: Widget = { ...question, id: 11, title: 'Elsewhere', builder: null, project_id: 2 };

function board(extra: Partial<DashboardView> = {}): DashboardView {
  return { id: 3, folder_id: 1, title: 'Sales', description: '', filters: [], tabs: [], widgets: [question, sqlCard, elsewhere], can_build: true, lock: null, delete_lock: null, filters_locked: false, ...extra };
}

const tree: WorkspaceTree = {
  projects: [{ id: 1, name: 'Main', path_only: false, can_build: true, folders: [], dashboards: [{ id: 3, title: 'Sales', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }],
  databases: [{ id: 1, name: 'Shop', kind: 'mysql', is_active: true }],
};

function render(path: string, view: DashboardView = board(), seen: WorkspaceTree = tree): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, person);
  client.setQueryData(dashboardQueryKey(3), view);
  client.setQueryData(WORKSPACE_TREE_KEY, seen);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/cards/:id/edit" element={<EditWidgetPage />} />
          <Route path="/dashboards/:id/edit" element={<DashboardEditorPage />} />
          <Route path="/filter" element={<FirstFilter view={view} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The dashboard's first filter, as the edit page has it once it is pressed. */
function FirstFilter({ view }: { view: DashboardView }) {
  const work = useFilterDrafts(view, false, () => undefined);
  if (work.selected === NONE) {
    work.select(0);
    return null;
  }
  return <FilterPanel work={work} />;
}

const open = (id: number) => `/cards/${String(id)}/edit?dashboard=3`;

describe('the card editor of someone who is not an admin', () => {
  test('a question on a database they use opens in the builder with its SQL', () => {
    const html = render(open(9));
    for (const part of [t('builder.sql_generated'), t('builder.edit_sql')]) {
      expect(html).toContain(part);
    }
  });

  test('a SQL card on a database they use opens in the SQL editor', () => {
    const html = render(open(10));
    for (const part of [t('editor.sql_tab'), t('editor.rows_tab')]) {
      expect(html).toContain(part);
    }
    // The one database there is leaves nothing to choose, and names the tables.
    expect(html).toContain(t('find.tables_of').replace('{name}', 'Shop'));
    expect(html).not.toContain(t('lock.database'));
  });

  test('a card on a database they do not use offers its looks and deleting, and says what it takes', () => {
    for (const id of [9, 11]) {
      const html = render(open(id), board(), { ...tree, databases: id === 9 ? [] : tree.databases });
      expect(html).toContain(t('lock.database'));
      expect(html).toContain(t('widgets.chart_type'));
      expect(html).toContain(t('build.delete_card'));
      for (const part of [t('editor.database'), t('find.tables_of').replace('{name}', 'Shop'), t('editor.tables'), t('builder.sql_by_builder'), t('editor.sql_tab'), 'cm-editor']) {
        expect(html).not.toContain(part);
      }
    }
  });

  test.each(['auto', 'off'] as const)('looks keeps the SQL card title editable and its saved click mode %s disabled', (click) => {
    const card: Widget = { ...elsewhere, visual_config: { ...elsewhere.visual_config, click } };
    const html = render(open(card.id), board({ widgets: [card] }));
    const title = html.match(/<input [^>]*value="Elsewhere"[^>]*>/)?.[0];
    expect(title).toBeDefined();
    expect(title).not.toMatch(/\b(disabled|readonly)\b/i);
    const group = html.split(t('editor.click_group'))[1]?.split('</section>')[0];
    expect(group).toContain('type="checkbox"');
    expect(group?.includes('checked=""')).toBe(click === 'auto');
    expect(group).toContain('disabled=""');
    expect(group).not.toContain(t('editor.click_hint'));
  });

  test('a card with an alert, or a dashboard with a public link, opens on its lock alone', () => {
    const alerted = render(open(9), board({ widgets: [{ ...question, locked: true }] }));
    expect(alerted).toContain(t('lock.card'));
    expect(alerted).not.toContain('<form');
    const linked = render(open(9), board({ lock: 'public_link' }));
    expect(linked).toContain(t('lock.dashboard'));
    expect(linked).not.toContain('<form');
  });

  test('where they do not build, the page is closed', () => {
    expect(render(open(9), board({ can_build: false }))).toContain(t('build.forbidden'));
  });
});

const queried: DashboardFilter = { name: 'city', label: 'City', kind: 'text', multiple: true, allowed_values: [], values_query: { project_id: 1 } };
const typed: DashboardFilter = { name: 'status', label: 'Status', kind: 'text', multiple: false, allowed_values: [] };

describe('edit mode for a builder', () => {
  test('a public link leaves the sentence and nothing to change', () => {
    const html = render('/dashboards/3/edit', board({ lock: 'public_link' }));
    expect(html).toContain(t('lock.dashboard'));
    expect(html).not.toContain(t('filters.title'));
    expect(html).not.toContain(t('widgets.title'));
  });

  test('an alert card is marked and keeps no controls, and a card on a database of no one’s role says so', () => {
    const html = render('/dashboards/3/edit', board({ delete_lock: 'alerts', widgets: [{ ...question, locked: true }, sqlCard, elsewhere] }));
    expect(html).toContain(t('lock.has_alert'));
    expect(html.split(t('build.other_database'))).toHaveLength(2);
    expect(html).toContain(`aria-label="${t('lock.card_label')}"`);
    expect(html).not.toContain('href="/cards/9/edit');
    expect(html).toContain('href="/cards/10/edit?dashboard=3"');
    expect(html).toContain(t('lock.delete.alerts'));
  });

  test('no filter is open until it is pressed', () => {
    const html = render('/dashboards/3/edit', board({ filters: [typed] }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('>Status<');
    expect(html).not.toContain('<form');
  });

  test('a held filter is read, with no way to remove it', () => {
    const html = render('/filter', board({ filters: [typed], filters_locked: true }));
    expect(html).toContain(t('lock.filter'));
    expect(html).toContain('<fieldset disabled=""');
    expect(html).not.toContain(t('filters.remove'));
  });

  test('a filter of their own may be changed, and given a query on a database they use', () => {
    const html = render('/filter', board({ filters: [typed] }));
    expect(html).not.toContain(t('lock.filter'));
    expect(html).toContain(t('filters.remove'));
    expect(html).not.toContain(t('lock.values_none'));
  });

  test('with no database to write on, a query is not theirs to give', () => {
    const html = render('/filter', board({ filters: [typed] }), { ...tree, databases: [] });
    expect(html).toContain(t('lock.values_none'));
  });

  test('a query of a database they do not use is held, and says why once', () => {
    const html = render('/filter', board({ filters: [queried] }));
    expect(html).toContain(t('lock.values'));
    expect(html).not.toContain(t('lock.filter'));
    expect(html).not.toContain(t('filters.remove'));
  });
});

describe('what a builder sends', () => {
  test('a query list goes back without the query they were not sent, and the server keeps its own', () => {
    const sent = toDashboardUpdate(board({ filters: [queried, typed] }), { title: 'Sales', description: '' });
    expect(sent.filters).toEqual([{ ...queried, values_query: null }, typed]);
    expect(toPreviewBody({ builder: contractDef() }, [queried], {})).toEqual({
      builder: contractDef(),
      filters: [{ ...queried, values_query: null }],
      values: {},
    });
  });

  test('a held filter goes back as saved, whatever the form would make of it, and is not judged', () => {
    const saved = { ...typed, label: '  Status  ' };
    const drafts = holdDrafts(toDrafts([queried, saved]), [queried, saved], true);
    expect(validateFilterNames(drafts)).toEqual([undefined, undefined]);
    expect(validateValuesSource(drafts)).toEqual([undefined, undefined]);
    expect(toFiltersUpdate(board(), drafts).filters).toEqual([{ ...queried, values_query: null }, saved]);
  });

  test('only a query list is held where the server holds nothing else', () => {
    const drafts = holdDrafts(toDrafts([queried, typed]), [queried, typed], false);
    expect(drafts.map((draft) => draft.kept !== undefined)).toEqual([true, false]);
  });
});
