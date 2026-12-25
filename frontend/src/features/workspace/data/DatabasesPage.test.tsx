import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { Me, WorkspaceDatabase, WorkspaceTree } from '../../../api/types';
import { t } from '../../../i18n';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../useWorkspaceTree';
import { DatabasesPage } from './DatabasesPage';

const databases: WorkspaceDatabase[] = [
  { id: 1, name: 'Shop', kind: 'mysql', is_active: true },
  { id: 2, name: 'Stock', kind: 'postgres', is_active: false },
];

function render(role: Me['role'], list: WorkspaceDatabase[] | null): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'a@example.com', name: '', role } satisfies Me);
  if (list !== null) {
    client.setQueryData(WORKSPACE_TREE_KEY, { projects: [], databases: list } satisfies WorkspaceTree);
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/data']}>
        <DatabasesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('lists each database with its engine as a link to its page, and says which is off', () => {
  const html = render('admin', databases);
  expect(html).toContain('href="/data/1"');
  expect(html).toContain('href="/data/2"');
  expect(html).toContain('MySQL');
  expect(html).toContain('PostgreSQL');
  expect(html.match(new RegExp(t('data.inactive'), 'g'))).toHaveLength(1);
  expect(html).toContain('href="/settings/databases"');
});

test('offers the connections page to an admin only', () => {
  expect(render('viewer', databases)).not.toContain('href="/settings/databases"');
});

test('with none, leads an admin to add the first, and shows nothing to anyone else', () => {
  const html = render('admin', []);
  expect(html).toContain(t('data.none'));
  expect(html.match(/href="\/settings\/databases[^"]*"/g)).toEqual(['href="/settings/databases/new"']);
  expect(render('viewer', [])).toBe('');
});

test('while the list is on its way the headline stands alone over skeletons', () => {
  const html = render('viewer', null);
  expect(html).toContain(t('nav.data'));
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toContain('href="/data/');
});
