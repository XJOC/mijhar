import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { Project } from '../../../api/types';
import { t } from '../../../i18n';
import { ProjectsPage } from './ProjectsPage';

const shop: Project = {
  id: 7, name: 'Sales', slug: 'sales', kind: 'mysql', env_url_key: null, connection: { host: 'db.example.com', port: 3307, user: 'reader', has_password: true },
  db_name: 'sales', max_connections: 3, max_rows: 5000, max_bytes: 8388608, query_timeout_ms: 10000, is_active: true,
};

const list = vi.hoisted((): { data: unknown } => ({ data: [] }));

vi.mock('../adminQueries', () => ({
  useProjects: () => ({ isPending: list.data === undefined, isError: false, data: list.data }),
}));

function render(projects: Project[] | undefined): string {
  list.data = projects;
  return renderToStaticMarkup(<MemoryRouter><ProjectsPage /></MemoryRouter>);
}

test('coming back to a row from the keyboard leaves room above both source links for the wrapped header', () => {
  const links = render([shop]).match(/<a [^>]*href="\/settings\/databases\/7(?:\/fields)?"[^>]*>/g) ?? [];
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect(link).toContain('scroll-mt-16');
    expect(link).toContain('max-[320px]:scroll-mt-28');
  }
});

test('a row says how its database is reached, and only what is out of the ordinary beside its name', () => {
  const html = render([shop]);
  expect(html).toContain('MySQL · db.example.com:3307');
  expect(html).not.toContain(t('projects.inactive'));
  expect(html).not.toContain(t('projects.no_password'));
  const off = render([{ ...shop, is_active: false, connection: { host: 'db.example.com', port: 3307, user: 'reader', has_password: false } }]);
  expect(off).toContain(t('projects.inactive'));
  expect(off).toContain(t('projects.no_password'));
});

test('a database reached by a variable shows its name, and one with no field permissions no link to them', () => {
  const html = render([{ ...shop, kind: 'postgres', connection: null, env_url_key: 'SALES_DB_URL' }]);
  expect(html).toContain('PostgreSQL · SALES_DB_URL');
  expect(html).not.toContain('/settings/databases/7/fields');
});

test('the list has one way to add a database, and an empty one has it in the middle', () => {
  for (const projects of [[shop], []]) {
    expect(render(projects).match(/href="\/settings\/databases\/new"/g)).toHaveLength(1);
  }
  expect(render([])).toContain(t('projects.empty'));
});

test('while the list is on its way the header stands over rows that are being read', () => {
  const html = render(undefined);
  expect(html).toContain(t('admin.projects'));
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toContain('/settings/databases/new');
});
