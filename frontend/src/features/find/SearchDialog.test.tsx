// What the search shows before the index arrives: it waits for the slowest database,
// and "recently opened" must not wait for it.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { RecentView } from '../../api/navigation';
import type { Me, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { RECENT_KEY } from '../browse/useFavorite';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { SearchDialog } from './SearchDialog';

const dashboard = { id: 3, title: 'مبيعات الشهر', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };
const tree: WorkspaceTree = {
  projects: [{ id: 2, name: 'المتجر', path_only: false, dashboards: [], folders: [{ id: 1, name: 'المبيعات', path_only: false, folders: [], dashboards: [dashboard] }] }],
  databases: [{ id: 7, name: 'قاعدة المتجر', kind: 'mysql', is_active: true }],
};
const me: Me = { id: 1, email: 'a@x.com', name: '', role: 'viewer' };

function render(recent: RecentView[] | null): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  if (recent !== null) {
    client.setQueryData(RECENT_KEY, recent);
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SearchDialog prompt="ابحث" tables onDismiss={() => undefined} onLeave={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('the search before anything is typed', () => {
  it('lists what was opened lately, with its place, while the index is still out', () => {
    const html = render([
      { kind: 'dashboard', id: 3, title: 'مبيعات الشهر', folder_id: 1, viewed_at: '2026-12-10 08:00:00' },
      { kind: 'table', project_id: 7, table: 'orders', viewed_at: '2026-12-10 07:00:00' },
      // No longer in the tree: left out.
      { kind: 'dashboard', id: 99, title: 'محذوفة', folder_id: 1, viewed_at: '2026-12-10 06:00:00' },
    ]);
    expect(html).toContain(t('find.recent'));
    expect(html).toContain('مبيعات الشهر');
    expect(html).toContain('المبيعات');
    expect(html).toContain('orders');
    expect(html).not.toContain('محذوفة');
    expect(html).not.toContain(t('find.loading'));
    expect(html).not.toContain('role="tab"');
  });

  it('explains what it covers to someone who has opened nothing', () => {
    const html = render([]);
    expect(html).toContain(t('find.first'));
    expect(html).toContain(t('find.first_hint'));
  });

  it('draws skeleton rows while the list of what was opened is out', () => {
    expect(render(null)).toContain(t('find.loading'));
  });
});
