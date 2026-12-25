import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { MAIL_KEY } from '../../../api/alerts';
import { ApiError } from '../../../api/client';
import type { DashboardView, Widget, WorkspaceTree } from '../../../api/types';
import { t } from '../../../i18n';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { newAlertPath } from '../../dashboards/alertLinks';
import { dashboardQueryKey } from '../../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { adminKeys } from '../adminQueries';
import { AlertEditorRoute } from './AlertEditorPage';
import { CardGroup } from './CardGroup';
import { dashboardsOf } from './cardIndex';

const flat: Widget = {
  id: 41, dashboard_id: 10, title: 'Sales by region', chart_type: 'pivot', tab_id: null, body: null,
  visual_config: { x: 'region', col_col: 'channel', y: ['sales'], money: [], click: 'off' },
  project_id: 5, position: 0, width: 12, height: 1, col: null, row: null,
};
const levels: Widget = {
  ...flat, id: 42, title: 'Sales by city',
  visual_config: { ...flat.visual_config, pivot_levels: { children: ['city'], measures: [{ as: 'sales', fn: 'sum' }] } },
};
const metric: Widget = {
  ...flat, id: 43, title: 'Net sales', chart_type: 'kpi', shared_metric: true, project_id: null,
  visual_config: { x: null, y: ['net_sales'], money: [], click: 'off' },
};
const comparison: Widget = {
  ...flat, id: 45, title: 'Sales by period', chart_type: 'kpi',
  visual_config: {
    x: 'day', y: ['sales'], kpi_mode: 'series', money: [], click: 'off',
    period: { from: 'start', to: 'end', time_zone: 'UTC', coverage_start: '2024-01-01', coverage_end: '2025-01-01', comparison: 'year' },
  },
};

function board(widgets: Widget[], id = 10): DashboardView {
  return {
    id, title: `Board ${String(id)}`, folder_id: 1, description: '', widgets, tabs: [], filters: [],
    can_build: true, lock: null, delete_lock: null, filters_locked: false,
  };
}

function tree(views: DashboardView[]): WorkspaceTree {
  const dashboards = views.map(({ id, title, widgets }) => ({
    id, title, card_count: widgets.length, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [],
  }));
  return { projects: [{ id: 1, name: 'Shop', path_only: false, dashboards, folders: [] }], databases: [] };
}

function group(view: DashboardView, cardId: number) {
  return renderToStaticMarkup(
    <CardGroup dashboards={dashboardsOf(tree([view]))} views={new Map([[view.id, view]])} dashboardId={view.id} view={view} cardId={cardId}
      fixed={false} name="" onDashboard={() => undefined} onCard={() => undefined} onName={() => undefined} />,
  );
}

/** The editor over the dashboards read. A key in `failed` had its last request fail, whether or not one before it brought data. */
function editor(views: DashboardView[], target?: Widget, { listed = views, failed = [] as readonly (readonly unknown[])[] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retryOnMount: false } } });
  client.setQueryData(ME_QUERY_KEY, { id: 1, name: '', email: 'admin@example.com', role: 'admin' });
  client.setQueryData(adminKeys.users, []);
  client.setQueryData(MAIL_KEY, { configured: true, utc_offset: '+03:00' });
  client.setQueryData(WORKSPACE_TREE_KEY, tree(listed));
  for (const view of views) client.setQueryData(dashboardQueryKey(view.id), view);
  for (const queryKey of failed) client.getQueryCache().build(client, { queryKey }).setState({ status: 'error', error: new ApiError(503, 'network') });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[target ? newAlertPath(target, {}) : '/settings/alerts/new']}>
        <AlertEditorRoute />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a direct alert link to a private dashboard or a multi-level pivot says why it cannot open a draft', () => {
  for (const [views, target, reason] of [
    [[board([flat, metric])], flat, 'editorLock.privateBoard'],
    [[board([flat, comparison])], flat, 'editorLock.privateBoard'],
    [[board([levels, flat])], levels, 'editorLock.pivot'],
  ] as const) {
    const html = editor([...views], target);
    expect(html).toContain(t(reason));
    expect(html).not.toContain(t('alert.card_gone'));
    expect(html).toContain('href="/"');
    expect(html).not.toContain('<form');
  }
  expect(editor([board([levels, flat])], flat)).toContain(flat.title);
});

test('a direct alert link to a card its dashboard no longer holds gives no other reason', () => {
  const html = editor([board([metric])], flat);
  expect(html).toContain(t('alert.card_gone'));
  expect(html).not.toContain(t('editorLock.privateBoard'));
  expect(html).not.toContain('<form');
});

test('a dashboard that did not load stays in the picker, and says so once it is chosen', () => {
  const [read, unread] = [board([flat]), board([{ ...flat, id: 51, dashboard_id: 11 }], 11)];
  const html = editor([read], undefined, { listed: [read, unread], failed: [dashboardQueryKey(unread.id)] });
  expect(html).toContain(read.title);
  expect(html).toContain(unread.title);
  expect(html).not.toContain(t('alert.board_unread'));
  const chosen = renderToStaticMarkup(
    <CardGroup dashboards={dashboardsOf(tree([unread]))} views={new Map()} dashboardId={unread.id} view={undefined} cardId={null}
      fixed={false} name="" onDashboard={() => undefined} onCard={() => undefined} onName={() => undefined} />,
  );
  expect(chosen).toContain(t('alert.board_unread'));
});

test('a card is not called gone while its dashboard, or the list of them, did not load', () => {
  const view = board([flat]);
  for (const failed of [dashboardQueryKey(view.id), WORKSPACE_TREE_KEY]) {
    const html = editor([], flat, { listed: [view], failed: [failed] });
    expect(html).toContain(t('action.retry'));
    expect(html).not.toContain(t('alert.card_gone'));
  }
});

test('a draft outlives a refresh of its dashboard that fails', () => {
  const view = board([flat]);
  const html = editor([view], flat, { failed: [dashboardQueryKey(view.id)] });
  expect(html).toContain('<form');
  expect(html).toContain(flat.title);
});

test('the dashboard picker excludes boards that cannot take alerts', () => {
  const blocked = board([flat, metric]);
  const allowed = board([{ ...flat, id: 51, dashboard_id: 11 }], 11);
  const html = editor([blocked, allowed]);
  expect(html).not.toContain(blocked.title);
  expect(html).toContain(allowed.title);
  expect(editor([blocked])).toContain(t('editorLock.noDashboard'));
});

test('the dashboard picker says which boards it leaves out, and only when it leaves one out', () => {
  const allowed = board([{ ...flat, id: 51, dashboard_id: 11 }], 11);
  const linked = board([flat]);
  linked.filters = [{ name: 'city', label: 'City', kind: 'text', multiple: false, allowed_values: [], depends_on: 'region' }];
  for (const blocked of [board([flat, metric]), board([flat, comparison]), linked, board([levels])]) {
    expect(editor([blocked, allowed])).toContain(t('editorLock.leftOut'));
    expect(editor([blocked])).toContain(`${t('editorLock.noDashboard')} ${t('editorLock.leftOut')}`);
  }
  // An empty board is missing too, and has nothing to explain.
  expect(editor([board([]), allowed])).not.toContain(t('editorLock.leftOut'));
  expect(editor([board([levels, flat])], flat)).not.toContain(t('editorLock.leftOut'));
  // An alert already on its card has no list to explain, whatever the other dashboards hold, and nothing to choose.
  const saved = renderToStaticMarkup(
    <CardGroup dashboards={dashboardsOf(tree([allowed]))} views={new Map([[linked.id, linked], [allowed.id, allowed]])} dashboardId={allowed.id}
      view={allowed} cardId={51} fixed name="" onDashboard={() => undefined} onCard={() => undefined} onName={() => undefined} />,
  );
  expect(saved).not.toContain(t('editorLock.leftOut'));
  expect(saved).toContain(`${allowed.title}</span>`);
  expect(saved).not.toContain('<select');
});

test.each([metric, comparison])('a newly private dashboard with card $id clears the old card and explains the lock', (privateCard) => {
  const html = group(board([flat, privateCard]), flat.id);
  expect(html).not.toContain(flat.title);
  expect(html).not.toContain(privateCard.title);
  expect(html).toContain(t('editorLock.privateBoard'));
  expect(html.match(/<select\b[^>]*>/g)?.[1]).toContain('disabled=""');
});

test('a dependent filter prevents choosing an alert even if its parent is missing', () => {
  const view = board([flat]);
  view.filters = [{ name: 'city', label: 'City', kind: 'text', multiple: false, allowed_values: [], depends_on: 'region' }];
  const html = group(view, flat.id);
  expect(html).not.toContain(flat.title);
  expect(html).toContain(t('editorLock.linked'));
});

test('a stale multi-level selection never falls back to the first supported card', () => {
  const html = group(board([flat, levels, { ...flat, id: 44, project_id: null, title: 'Unavailable' }]), levels.id);
  expect(html).not.toContain(levels.title);
  expect(html).not.toContain('Unavailable');
  expect(html).toContain(flat.title);
  expect(html).toContain(t('editorLock.pivot'));
  expect(html).toContain(`<option value="" selected="">${t('alert.choose_card')}</option>`);
  expect(html.match(/<select\b[^>]*>/g)?.[1]).not.toContain('disabled=""');
});
