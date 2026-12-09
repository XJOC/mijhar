import { expect, test } from 'vitest';

import type { Me, WorkspaceProject, WorkspaceTree } from '../../api/types';
import { browsableProjects, visibleSections } from './sections';

const admin: Me = { id: 1, email: 'a@x.com', name: 'A', role: 'admin' };
const viewer: Me = { id: 2, email: 'v@x.com', name: 'V', role: 'viewer' };

function tree(...browse: boolean[]): WorkspaceTree {
  const projects: WorkspaceProject[] = browse.map((can, index) => ({
    id: index + 1,
    name: `p${String(index)}`,
    slug: `p${String(index)}`,
    can_browse_tables: can,
    folders: [],
  }));
  return { projects };
}

const ids = (user: Me, data: WorkspaceTree | undefined) => visibleSections(user, data).map((section) => section.id);

test('an admin with a browsable project sees all four sections in order', () => {
  expect(ids(admin, tree(true))).toEqual(['home', 'dashboards', 'data', 'settings']);
});

test('a viewer never sees settings', () => {
  expect(ids(viewer, tree(true))).toEqual(['home', 'dashboards', 'data']);
});

test('a viewer who may browse no tables sees two items', () => {
  expect(ids(viewer, tree(false, false))).toEqual(['home', 'dashboards']);
});

test('data waits for the tree', () => {
  expect(ids(admin, undefined)).toEqual(['home', 'dashboards', 'settings']);
});

test('only projects with table browsing count as databases', () => {
  expect(browsableProjects(tree(true, false, true)).map((project) => project.id)).toEqual([1, 3]);
});
