import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { Me, WorkspaceDatabase, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { DatabasePage } from '../workspace/data/DatabasePage';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { schemaQueryKey } from './schema';
import { TableAdminActions } from './TableAdminActions';

const selected: WorkspaceDatabase = { id: 1, name: 'Shop', kind: 'mysql', is_active: true, builder_only: true, field_scope: 'selected' };
const full: WorkspaceDatabase = { ...selected, id: 7, name: 'Sales', field_scope: 'all' };

function workspace(databases: WorkspaceDatabase[], builds: boolean) {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'a@example.com', name: '', role: 'viewer' } satisfies Me);
  client.setQueryData(WORKSPACE_TREE_KEY, {
    projects: [{ id: 2, name: 'Reports', path_only: false, can_build: builds, folders: [], dashboards: [] }],
    databases,
  } satisfies WorkspaceTree);
  return client;
}

function render(projectId: number, databases: WorkspaceDatabase[], builds = true) {
  const client = workspace(databases, builds);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TableAdminActions projectId={projectId} table="orders" editing={false} onToggleEditing={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TableAdminActions', () => {
  it('never borrows builder access from another database', () => {
    expect(render(1, [selected])).toBe('');
    expect(render(1, [full, selected])).toBe('');
    expect(render(1, [full])).toBe('');
  });

  it('links the current table for a MySQL builder without requiring SQL', () => {
    const html = render(7, [selected, full]);
    expect(html).toContain(t('explorer.ask_from_table'));
    expect(html).toContain('/editor/new?project=7&amp;table=orders');
    expect(render(7, [full], false)).toBe('');
    expect(render(7, [{ ...full, is_active: false }])).toBe('');
  });
});

it('keeps the selected database browsable without offering SQL on a different database', () => {
  const client = workspace([selected, { ...full, builder_only: false }], true);
  client.setQueryData(schemaQueryKey(1), { tables: [{ name: 'orders', columns: [], relations: [], approx_rows: null }] });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/data/1']}>
        <Routes>
          <Route path="/data/:id" element={<DatabasePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toContain('href="/data/1/orders"');
  expect(html).not.toContain('/questions/new');
});
