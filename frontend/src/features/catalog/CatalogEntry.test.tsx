import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { Me, Question, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { BuilderEnvProvider } from '../builder/BuilderContext';
import { CatalogFolders } from '../builder/CatalogWay';
import { emptyDef } from '../builder/defOps';
import { TableStart } from '../builder/TableStart';
import { schemaQuery } from '../builder/testShelf';
import { QuestionEditor } from '../editor/QuestionEditor';
import { schemaQueryKey } from '../explorer/schema';
import { questionFolders } from '../questions/access';
import { SubjectContext } from '../questions/words';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { CatalogFolderContext } from './catalogFolder';
import { catalogDestinations, modelSetupPath } from './catalogRoute';

const author: Me = { id: 4, role: 'viewer', email: '', name: '', access_revision: 'one' };
const admin: Me = { ...author, id: 1, role: 'admin' };
const tree: WorkspaceTree = {
  databases: [{ id: 2, name: 'Database', kind: 'mysql', is_active: true, field_scope: 'all', builder_only: true }],
  projects: [{ id: 5, name: 'Shipping', path_only: false, can_build: true, folders: [], dashboards: [] }],
};

function page(path: string, user: Me, content: ReactNode, workspace: WorkspaceTree) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(ME_QUERY_KEY, user);
  client.setQueryData(WORKSPACE_TREE_KEY, workspace);
  client.setQueryData(schemaQueryKey(2), { tables: [] });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>{content}</MemoryRouter>
    </QueryClientProvider>
  );
}

function render(path: string, user: Me, content: ReactNode, workspace = tree) {
  return renderToStaticMarkup(page(path, user, content, workspace));
}

function saved(change: Partial<Question> = {}): Question {
  return {
    id: 7, project_id: 2, folder_id: 5, title: 'Saved', builder: { ...emptyDef(), table: 'shipments' },
    chart_type: 'table', visual_config: { x: null, y: [], money: [] }, can_build: true, lock: null,
    filters: [], dashboards: [], hidden_dashboards: 0, trashed_dashboards: 0, ...change,
  };
}

test('only an admin editing an eligible saved question can start a review', () => {
  expect(modelSetupPath(admin, tree, saved())).toBe('/catalog?project=2&folder=5&question=7');
  for (const closed of [
    modelSetupPath(author, tree, saved()), modelSetupPath({ ...admin, access_revision: '' }, tree, saved()),
    modelSetupPath(admin, tree, saved({ builder: null })), modelSetupPath(admin, tree, saved({ lock: 'public_link' })),
    modelSetupPath(admin, tree, saved({ can_build: false })), modelSetupPath(admin, tree, saved({ project_id: 3 })),
  ]) expect(closed).toBeNull();
});

/** The start page as the editor holds it: `folderId` is where the draft will be saved. */
function start(subject: 'card' | 'question', folderId = 5) {
  const env = { projectId: 2, admin: false, def: emptyDef(), labels: new Map(), filters: [], schema: { tables: [] } };
  return (
    <SubjectContext value={subject}>
      <CatalogFolderContext value={folderId}>
        <BuilderEnvProvider value={env}><TableStart query={schemaQuery('ready', env.schema)} head={null} onSql={undefined} database={null} /></BuilderEnvProvider>
      </CatalogFolderContext>
    </SubjectContext>
  );
}

test('new questions use the live database and a buildable destination without replacing the copy action', () => {
  const path = '/questions/new?folder=5&database=1&title=private';
  const html = render(path, author, start('question'));
  expect(html).toContain(t('shelf.saved'));
  expect(html).toContain(t('catalogHome.fromCatalog'));
  expect(html).toContain('href="/catalog?project=2&amp;folder=5"');
  expect(html).not.toContain('private');
  const restricted: WorkspaceTree = { ...tree, databases: tree.databases.map(db => ({ ...db, field_scope: 'selected' })) };
  for (const closed of [
    render(path, author, start('question'), restricted), render(path, author, start('question'), { ...tree, projects: [] }),
    render(path, author, start('card')), render('/questions/7/edit', author, start('question')),
  ]) {
    expect(closed).not.toContain(t('catalogHome.fromCatalog'));
    expect(closed).toContain(t('shelf.saved'));
  }
});

const workspace: WorkspaceTree = {
  ...tree,
  projects: tree.projects.flatMap((project) => [
    { ...project, id: 3, name: 'Packing' }, project, { ...project, id: 6, name: 'Restricted', can_build: false },
  ]),
};

async function editor(folderId: number, path: string) {
  const content = (
    <SubjectContext value="question">
      <QuestionEditor
        question={null}
        folderId={folderId}
        folders={questionFolders(workspace.projects, false)}
        databaseId={2}
        databases={workspace.databases}
        admin={false}
        access="uses"
        entry={{ builder: true, table: null, needsDashboard: false }}
        directSql={false}
      />
    </SubjectContext>
  );
  const stream = await renderToReadableStream(page(path, author, content, workspace));
  await stream.allReady;
  return new Response(stream).text();
}

test('with several folders the start page only offers the catalog, and names none of them', async () => {
  for (const [folder, path] of [[3, '/questions/new?folder=5&database=1'], [5, '/questions/new']] as const) {
    const html = await editor(folder, path);
    expect(html).toContain(t('shelf.saved'));
    expect(html).toContain(t('catalogHome.fromCatalog'));
    for (const early of ['href="/catalog', '<select', 'Packing', 'Shipping']) expect(html).not.toContain(early);
  }
});

test('losing the draft folder does not redirect to another writable folder from the URL', async () => {
  const html = await editor(6, '/questions/new?folder=5');
  expect(html).toContain(t('shelf.saved'));
  expect(html).not.toContain(t('catalogHome.fromCatalog'));
  expect(html).not.toContain('Restricted');
  expect(render('/questions/new?folder=6', author, start('question', 6), workspace)).not.toContain(t('catalogHome.fromCatalog'));
});

test('asked which folder, each one theirs is its own way to the catalog, and the draft\'s is the one in hand', () => {
  const { folders } = catalogDestinations(author, workspace, 2) ?? { folders: [] };
  const html = render('/questions/new', author, <CatalogFolders projectId={2} folderId={5} folders={folders} origin="here" />, workspace);
  const ways = html.match(/<a .*?<\/a>/g) ?? [];
  expect(ways.map((way) => /folder=(\d+)/.exec(way)?.[1])).toEqual(['3', '5']);
  expect(ways.map((way) => way.includes('data-first'))).toEqual([false, true]);
  expect(ways[0]).toContain('Packing');
  expect(ways[1]).toContain('Shipping');
  expect(html).not.toContain('Restricted');
});
