import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, test } from 'vitest';

import type { DashboardView, Me, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { DashboardPage } from './DashboardPage';
import { DashboardScreen } from './DashboardScreen';
import { dashboardQueryKey } from './useDashboard';
import { widgetRunKey } from './useWidgetRun';

// What the board offers follows the server's `can_build` and locks, never the role's name beyond what is the
// admin's alone (sharing, reports, alerts).

const admin: Me = { id: 1, email: 'admin@example.com', name: '', role: 'admin' };
const person: Me = { id: 2, email: 'b@example.com', name: '', role: 'viewer' };

function card(id: number, extra: Partial<Widget> = {}): Widget {
  return {
    id,
    dashboard_id: 3,
    tab_id: null,
    title: `Card ${String(id)}`,
    chart_type: 'table',
    body: null,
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

function board(extra: Partial<DashboardView> = {}): DashboardView {
  return {
    id: 3,
    folder_id: 1,
    title: 'Sales',
    description: '',
    filters: [],
    tabs: [],
    widgets: [card(1), card(2)],
    can_build: true,
    lock: null,
    delete_lock: null,
    filters_locked: false,
    ...extra,
  };
}

const tree: WorkspaceTree = {
  projects: [{ id: 1, name: 'Main', path_only: false, can_build: true, folders: [], dashboards: [{ id: 3, title: 'Sales', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }],
  databases: [{ id: 1, name: 'Shop', kind: 'mysql', is_active: true }],
};

function render(me: Me, view: DashboardView): string {
  const client = new QueryClient();
  client.setQueryData(['dashboard-screen'], () => DashboardScreen);
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(dashboardQueryKey(3), view);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  for (const widget of view.widgets) {
    client.setQueryData(widgetRunKey(widget.id, {}), { columns: ['id'], rows: [[1]], truncated: false });
  }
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

const EDIT_LINK = 'href="/dashboards/3/edit"';
const MENU = t('browse.actions_of').replace('{name}', 'Sales');
const SHARE = t('board.share');

describe('the title row and the cards', () => {
  test('offers direct arrangement on editable boards to both builders and admins', () => {
    const trigger = `aria-label="${t('arrange.menu')}"`;
    for (const me of [admin, person]) {
      expect(render(me, board())).toContain(trigger);
      expect(render(me, board({ widgets: [] }))).toContain(trigger);
      expect(render(me, board({ lock: 'public_link' }))).not.toContain(trigger);
      expect(render(me, board({ can_build: false }))).not.toContain(trigger);
    }
  });

  test('an admin shares, edits and opens each card, with nothing locked', () => {
    const html = render(admin, board());
    for (const part of [SHARE, EDIT_LINK, MENU, 'href="/cards/1/edit?dashboard=3"', 'href="/cards/2/edit?dashboard=3"']) {
      expect(html).toContain(part);
    }
    const actions = [EDIT_LINK, t('export.open'), SHARE, t('dashboard.refresh_all'), MENU];
    const positions = actions.map((action) => html.indexOf(action));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(html).not.toContain(t('lock.dashboard'));
    expect(html).not.toContain(t('lock.card'));
  });

  test('editing and adding a card keep their whole names beside the short words a narrow window shows', () => {
    const html = render(person, board());
    for (const [name, word] of [[t('board.edit'), t('action.edit')], [t('widgets.add'), t('board.short_card')]]) {
      expect(html).toContain(`aria-label="${String(name)}"`);
      expect(html).toContain(`<span class="hidden short-words:inline">${String(word)}</span>`);
    }
  });

  test('someone who builds there edits and opens each card, and does not share', () => {
    const html = render(person, board());
    for (const part of [EDIT_LINK, MENU, 'href="/cards/1/edit?dashboard=3"', 'href="/cards/2/edit?dashboard=3"']) {
      expect(html).toContain(part);
    }
    expect(html).not.toContain(SHARE);
  });

  test('a viewer is offered nothing to change and told of no lock', () => {
    const html = render(person, board({ can_build: false }));
    for (const part of [SHARE, EDIT_LINK, MENU, '/cards/', t('board.edit'), t('widgets.add'), t('lock.dashboard'), t('lock.card')]) {
      expect(html).not.toContain(part);
    }
  });
});

describe('locks', () => {
  test('a public link says so under the title, and the edit button is the lock, not a missing button', () => {
    const html = render(person, board({ lock: 'public_link', delete_lock: 'public_link' }));
    expect(html.split(t('lock.dashboard')).length).toBeGreaterThan(2);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain(t('board.edit'));
    expect(html).not.toContain(EDIT_LINK);
    expect(html).not.toContain('/cards/');
  });

  test('a card with an alert shows its lock where edit would be, and the others stay open', () => {
    const view = board({ delete_lock: 'alerts', widgets: [card(1, { locked: true }), card(2, { locked: false })] });
    const html = render(person, view);
    expect(html).toContain(t('lock.card'));
    expect(html).toContain('data-card-tool="locked"');
    expect(html).not.toContain('href="/cards/1/edit');
    expect(html).toContain('href="/cards/2/edit?dashboard=3"');
    expect(html).toContain(EDIT_LINK);
  });
});
