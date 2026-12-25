import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, test } from 'vitest';

import type { Me, Project, WorkspaceDatabase, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { adminKeys } from '../admin/adminQueries';
import { ME_QUERY_KEY } from '../auth/useMe';
import { schemaQueryKey } from '../explorer/schema';
import { folderPaths } from '../workspace/treeModel';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { FolderPick } from './FolderPick';
import { NewQuestionPage } from './QuestionEditorPage';

const DATABASES: WorkspaceDatabase[] = [
  { id: 1, name: 'Alpha', kind: 'mysql', is_active: true },
  { id: 3, name: 'Store', kind: 'mysql', is_active: true },
  { id: 4, name: 'Archive', kind: 'sqlite', is_active: true },
];

const PROJECTS: Project[] = DATABASES.map((db) => ({
  ...db,
  slug: db.name.toLowerCase(),
  env_url_key: null,
  connection: null,
  db_name: db.name.toLowerCase(),
  max_connections: 4,
  max_rows: 1000,
  max_bytes: 1024,
  query_timeout_ms: 5000,
}));

const TREE: WorkspaceTree = {
  projects: [{ id: 2, name: 'المبيعات', path_only: false, can_build: true, folders: [], dashboards: [] }],
  databases: DATABASES,
};

function render(path: string, role: Me['role'] = 'admin', projects: WorkspaceTree['projects'] = TREE.projects, named = true): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'a@example.com', name: '', role } satisfies Me);
  client.setQueryData(WORKSPACE_TREE_KEY, { ...TREE, projects });
  client.setQueryData(schemaQueryKey(3), { tables: [{ name: 'order items', columns: [], approx_rows: null, relations: [] }] });
  if (named) {
    client.setQueryData(['projects', 3, 'labels'], { tables: [] });
  }
  if (role === 'admin') {
    client.setQueryData(adminKeys.projects, PROJECTS);
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/questions/new" element={<NewQuestionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const originalWindow = globalThis.window;

afterEach(() => {
  Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
});

function stubLastDatabase(id: string | null) {
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: { getItem: () => id } },
    configurable: true,
    writable: true,
  });
}

describe('NewQuestionPage without a project to save in', () => {
  it('offers an admin a link to create the first project on Home', () => {
    const html = render('/questions/new', 'admin', []);
    expect(html).toContain(t('question.no_project'));
    expect(html).toContain('href="/"');
    expect(html).toContain(t('browse.new_project'));
    expect(html).not.toContain(t('build.forbidden'));
  });

  it('keeps the permission message for viewers without a writable project', () => {
    const readOnly = TREE.projects.map((project) => ({ ...project, can_build: false }));
    for (const projects of [[], readOnly]) {
      const html = render('/questions/new?sql=1', 'viewer', projects);
      expect(html).toContain(t('build.forbidden'));
      expect(html).not.toContain(t('question.no_project'));
      expect(html).not.toContain(t('browse.new_project'));
      expect(html).not.toContain(t('editor.sql_label'));
    }
  });
});

test('the word beside the folder choice keeps its width, since the header may break long words', () => {
  const html = renderToStaticMarkup(<FolderPick folders={folderPaths(TREE.projects)} value={2} onChange={() => undefined} />);
  expect(html).toMatch(new RegExp(`<label[^>]*class="shrink-0 [^>]*>${t('question.folder')}</label><select`));
});

describe('NewQuestionPage SQL entry', () => {
  it('starts a MySQL question in the builder by default', () => {
    const html = render('/questions/new?folder=2');
    expect(html).toContain(t('shelf.start_title'));
    expect(html).toContain(t('editor.database'));
    expect(html).not.toContain(t('editor.find_column'));
    expect(html).not.toContain(t('editor.sql_label'));
  });

  it('starts directly in SQL when sql=1, keeping the last-used database selected', () => {
    stubLastDatabase('3');
    const html = render('/questions/new?folder=2&sql=1');
    expect(html).toContain(t('editor.sql_label'));
    expect(html).not.toContain(t('builder.sql_generated'));
    expect(html).not.toContain(t('builder.reattach'));
    expect(html).toMatch(/<option value="3" selected="">Store<\/option>/);
  });

  it('selects the database from the address when opened from a database page', () => {
    stubLastDatabase('1');
    const adminHtml = render('/questions/new?folder=2&sql=1&database=3', 'admin');
    expect(adminHtml).toContain(t('editor.sql_label'));
    expect(adminHtml).not.toContain(t('builder.sql_generated'));
    expect(adminHtml).toMatch(/<option value="3" selected="">Store<\/option>/);

    const builderHtml = render('/questions/new?folder=2&sql=1&database=3', 'viewer');
    expect(builderHtml).toContain(t('editor.sql_label'));
    expect(builderHtml).toMatch(/<option value="3" selected="">Store<\/option>/);
  });

  it('unfolds the phone editor only when SQL was explicitly chosen', () => {
    const ordinary = render('/questions/new?folder=2&database=4');
    expect(ordinary).toContain(t('editor.show_query'));
    expect(ordinary).not.toContain(t('editor.hide_query'));
    for (const path of ['/questions/new?folder=2&sql=1', '/questions/new?folder=2&database=4&sql=1']) {
      const direct = render(path);
      expect(direct).toContain(t('editor.hide_query'));
      expect(direct).not.toContain(t('editor.show_query'));
    }
  });

  it('starts from the current MySQL table and never carries it to a fallback database or SQL', () => {
    const address = '/questions/new?folder=2&table=order+items&database=';
    // A new question is asked on its own page of steps, before there is an answer.
    const steps = 'data-zone="table"';
    const ready = render(address + '3');
    expect(ready).toContain(steps);
    expect(ready).not.toContain('data-answer');
    // Its own words are its name until one is written, so nothing asks for one before the save.
    expect(ready).not.toContain(t('question.note_blank_title'));
    expect(ready).toContain('placeholder="order items"');
    // A table is not called by its name in the database while the one people know it by may be on its way.
    expect(render(address + '3', 'admin', TREE.projects, false)).toContain(`placeholder="${t('question.name')}"`);
    expect(ready).not.toContain(t('question.builder_note_blank'));
    expect(render(address + '999')).toContain(t('shelf.start_title'));
    for (const suffix of ['999', '3&sql=1', '4']) {
      expect(render(address + suffix)).not.toContain(steps);
    }
  });

  it('falls back to startingDatabase when the address names an unknown database', () => {
    const html = render('/questions/new?folder=2&sql=1&database=999');
    expect(html).toContain(t('editor.sql_label'));
    expect(html).toMatch(/<option value="1" selected="">Alpha<\/option>/);
  });
});
