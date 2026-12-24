import { expect, test } from 'vitest';

import type { Me, Question, WorkspaceDatabase, WorkspaceTree } from '../../api/types';
import { emptyDef } from '../builder/defOps';
import { catalogAccess, catalogPath, isModelSource, readCatalogRoute } from './catalogRoute';

const destination = { projectId: 2, folderId: 5 };
const admin: Me = { id: 1, email: '', name: '', role: 'admin', access_revision: 'a' };
const author: Me = { ...admin, role: 'viewer', role_id: 3 };
const db: WorkspaceDatabase = {
  id: 2, name: 'Warehouse', kind: 'mysql', is_active: true, field_scope: 'all', builder_only: true,
};
const folder = { id: 5, name: 'Operations', path_only: false, can_build: true, folders: [], dashboards: [] };
const tree: WorkspaceTree = { projects: [folder], databases: [db] };

test('links carry ids and the chosen task alone, including when switching away from a question', () => {
  const source = { ...destination, questionId: 9, title: 'private', sql_query: 'hidden' };
  expect(catalogPath(source)).toBe('/catalog?project=2&folder=5');
  expect(catalogPath(source, { questionId: 9 })).toBe('/catalog?project=2&folder=5&question=9');
  expect(catalogPath(source, { metrics: true })).toBe('/catalog?project=2&folder=5&view=metrics');
  const path = catalogPath(source, { modelId: 8, metrics: true });
  expect(path).toBe('/catalog?project=2&folder=5&model=8&view=metrics');
  expect(readCatalogRoute(new URLSearchParams(path.split('?')[1]))).toEqual({ ...destination, modelId: 8, metrics: true });
});

test.each([
  '', 'project=2', 'folder=5', 'project=2&folder=5&model=0', 'project=2&folder=5&question=-1',
  'project=2&folder=5&question=8&model=7', 'project=2&folder=5&question=8&view=metrics',
  'project=2&folder=5&folder=6', 'project=2&folder=5&view=other', 'project=2&folder=5&title=test',
  'project=2&folder=5&model=8&model=8', 'project=2&folder=5&model=', 'project=2&folder=5&model=1e2',
  'project=2&folder=5.1', 'project=9007199254740993&folder=5',
])('rejects ambiguous or malformed addresses before a request: %s', (search) => {
  expect(readCatalogRoute(new URLSearchParams(search))).toBeNull();
});

test('full builder access without SQL opens the catalog, publishing is admin only', () => {
  expect(catalogAccess(author, tree, destination)).toMatchObject({ admin: false, database: db, folder });
  const publishing = { ...destination, questionId: 7 };
  expect(catalogAccess(author, tree, publishing)).toBeNull();
  expect(catalogAccess(admin, tree, publishing)).toMatchObject({ admin: true });
});

test('the destination and the active source must both be authorable in a verified session', () => {
  expect(catalogAccess({ ...admin, access_revision: '' }, tree, destination)).toBeNull();
  for (const change of [{ id: 6 }, { can_build: false }, { path_only: true }]) {
    expect(catalogAccess(author, { ...tree, projects: [{ ...folder, ...change }] }, destination)).toBeNull();
  }
  const databases: WorkspaceDatabase[] = [
    { ...db, field_scope: 'selected' }, { ...db, is_active: false }, { ...db, kind: 'sqlite' }, { ...db, id: 8 },
  ];
  for (const database of databases) {
    expect(catalogAccess(author, { ...tree, databases: [database] }, destination)).toBeNull();
  }
});

const builder = { ...emptyDef(), table: 'shipments' };
const question: Question = {
  id: 9, title: 'Completed', project_id: 2, folder_id: 5, chart_type: 'table',
  builder, visual_config: { x: null, y: [], money: [] }, filters: [], can_build: true, lock: null,
  dashboards: [], hidden_dashboards: 0, trashed_dashboards: 0,
};

test('the source action requires an editable, independent builder with room for another stage', () => {
  expect(isModelSource(question, 2)).toBe(true);
  expect(isModelSource(question, 4)).toBe(false);
  const unavailable: Partial<Question>[] = [
    { can_build: false }, { lock: 'alerts' }, { builder: null }, { rows_sql: 'hidden' },
    { builder: { ...builder, source: { ...builder, computed: [{ name: 'n', type: 'number', expr: '1' }] } } },
    { builder: { ...builder, source: { ...builder, conditions: [
      { op: 'filter', column: { table: 'shipments', name: 'city' }, filter: 'city' },
    ] } } },
    { builder: { ...builder, source: { ...builder, source: { ...builder, source: { ...builder, source: builder } } } } },
  ];
  for (const change of unavailable) expect(isModelSource({ ...question, ...change }, 2)).toBe(false);
});
