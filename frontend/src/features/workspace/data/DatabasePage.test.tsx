import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { Me, WorkspaceDatabase, WorkspaceFolder, WorkspaceTree } from '../../../api/types';
import { t } from '../../../i18n';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../useWorkspaceTree';
import { DatabasePage } from './DatabasePage';

const DATABASES: WorkspaceDatabase[] = [
  { id: 1, name: 'Shop', kind: 'mysql', is_active: true },
  { id: 3, name: 'Warehouse', kind: 'mysql', is_active: true },
];

const folder = (id: number, name: string, can_build: boolean, extra: Partial<WorkspaceFolder> = {}): WorkspaceFolder => ({
  id,
  name,
  path_only: false,
  can_build,
  folders: [],
  dashboards: [],
  ...extra,
});

function render(role: Me['role'], projects: WorkspaceFolder[], databases: WorkspaceDatabase[] = DATABASES, path = '/data/3'): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'a@example.com', name: '', role } satisfies Me);
  client.setQueryData(WORKSPACE_TREE_KEY, { projects, databases } satisfies WorkspaceTree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/data/:id" element={<DatabasePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DatabasePage SQL entry', () => {
  it('keeps the database action in the title row before the table filter', () => {
    const html = render('admin', [folder(4, 'المبيعات', false)]);
    const title = html.indexOf('Warehouse</h1>');
    const sql = html.indexOf(t('new.sql'));
    const end = html.indexOf('</header>', title);
    const filter = html.indexOf('type="search"');
    expect(title).toBeGreaterThan(-1);
    expect(sql).toBeGreaterThan(title);
    expect(end).toBeGreaterThan(sql);
    expect(filter).toBeGreaterThan(end);
  });

  it('offers "استعلام SQL" with the database chosen for an admin when a folder exists', () => {
    const html = render('admin', [folder(4, 'المبيعات', false)]);
    expect(html).toContain(t('new.sql'));
    expect(html).toContain('href="/questions/new?folder=4&amp;sql=1&amp;database=3"');
  });

  it('offers "استعلام SQL" to a builder whose role uses the database, using their buildable folder', () => {
    const tree = [folder(1, 'المتجر', false, { path_only: true, folders: [folder(2, 'التقارير', true)] })];
    const html = render('viewer', tree);
    expect(html).toContain(t('new.sql'));
    expect(html).toContain('href="/questions/new?folder=2&amp;sql=1&amp;database=3"');
  });

  it('hides "استعلام SQL" from a viewer who browses the database but builds nowhere', () => {
    const html = render('viewer', [folder(1, 'المبيعات', false)]);
    expect(html).toContain('Warehouse');
    expect(html).not.toContain(t('new.sql'));
    expect(html).not.toContain('/questions/new');
  });

  it('hides "استعلام SQL" when there is no folder to save a question in', () => {
    const html = render('admin', []);
    expect(html).toContain('Warehouse');
    expect(html).not.toContain(t('new.sql'));
    expect(html).not.toContain('/questions/new');
  });
});
