import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { MAIL_KEY } from '../../../api/alerts';
import type { DashboardView, Me, Widget, WorkspaceTree } from '../../../api/types';
import { t } from '../../../i18n';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { dashboardQueryKey } from '../../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { adminKeys } from '../adminQueries';
import { AlertEditorRoute } from './AlertEditorPage';

const ME: Me = { id: 1, email: 'admin@example.invalid', name: 'Admin', role: 'admin', role_id: 1, role_name: 'admin' };
const TREE: WorkspaceTree = {
  projects: [{
    id: 1, name: 'Shop', path_only: false, folders: [],
    dashboards: [{ id: 100, title: 'Orders', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }],
  }],
  databases: [],
};
const card = (id: number, partial: Partial<Widget> = {}): Widget => ({
  id, dashboard_id: 100, tab_id: null, title: 'Total', chart_type: 'kpi', body: null, visual_config: { x: null, y: [], money: [] },
  position: 0, width: 12, height: 1, col: null, row: null, project_id: 1, ...partial,
});

/** A link to the editor, as an old message or a bookmark holds it, on a board that has changed since. */
function open(wanted: number, widgets: Widget[]) {
  const board: DashboardView = {
    id: 100, folder_id: 1, title: 'Orders', description: '', filters: [], tabs: [], widgets,
    can_build: true, lock: null, delete_lock: null, filters_locked: false,
  };
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, ME);
  client.setQueryData(MAIL_KEY, { configured: true, from: 'reports@example.invalid', utc_offset: '+03:00' });
  client.setQueryData(adminKeys.users, []);
  client.setQueryData(WORKSPACE_TREE_KEY, TREE);
  client.setQueryData(dashboardQueryKey(100), board);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/settings/alerts/new?dashboard=100&card=${String(wanted)}`]}>
        <AlertEditorRoute />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a link to a card on a board that became private says why, with a way back and no draft', () => {
  const html = open(41, [card(41), card(42, { shared_metric: true, project_id: null })]);
  expect(html).toContain(t('editorLock.privateBoard'));
  expect(html).not.toContain(t('alert.card_gone'));
  expect(html).toContain('href="/"');
  expect(html).not.toContain('<form');
});

test('a link to a card the board no longer holds gives no other reason', () => {
  const html = open(99, [card(41), card(42, { shared_metric: true, project_id: null })]);
  expect(html).toContain(t('alert.card_gone'));
  expect(html).not.toContain(t('editorLock.privateBoard'));
});
