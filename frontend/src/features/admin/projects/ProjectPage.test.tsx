import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { Project } from '../../../api/types';
import { t } from '../../../i18n';
import { adminKeys } from '../adminQueries';
import { ProjectPage } from './ProjectPage';

const shop: Project = {
  id: 7, name: 'Sales', slug: 'sales', kind: 'mysql', env_url_key: null, connection: { host: 'db.example.com', port: 3307, user: 'reader', has_password: true },
  db_name: 'sales', max_connections: 3, max_rows: 5000, max_bytes: 8388608, query_timeout_ms: 10000, is_active: true,
};

function render(projects: Project[]): string {
  const client = new QueryClient();
  client.setQueryData(adminKeys.projects, projects);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/settings/databases/7']}>
        <Routes>
          <Route path="/settings/databases/:id" element={<ProjectPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a project missing from the list links back home without asking for a refresh', () => {
  const html = render([]);
  expect(html).toContain(t('state.not_found'));
  expect(html).not.toContain(t('errors.not_found'));
  expect(html).toContain('href="/"');
});

test('the page says where its database is, tests what is saved and leads to its tables', () => {
  const html = render([shop]);
  expect(html).toContain('MySQL · db.example.com:3307');
  expect(html).toContain(`>${t('projects.test')}<`);
  expect(html).toContain('href="/data/7"');
  expect(html).toContain('href="/settings/databases/7/fields"');
  expect(html).toContain(`>${t('projects.disable')}<`);
});

test('a database that is off can be tested and turned on, and has no tables to browse', () => {
  const html = render([{ ...shop, is_active: false }]);
  expect(html).toContain(`>${t('projects.test')}<`);
  expect(html).toContain(`>${t('projects.enable')}<`);
  expect(html).not.toContain('href="/data/7"');
  expect(html).toContain(t('projects.disable_effect'));
});

test('field permissions are offered for MySQL alone', () => {
  expect(render([{ ...shop, kind: 'postgres', connection: null, env_url_key: 'SALES_DB_URL' }])).not.toContain('/settings/databases/7/fields');
});
