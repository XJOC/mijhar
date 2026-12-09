import { expect, test } from 'vitest';

import type { WorkspaceProject, WorkspaceTree } from '../../api/types';
import { browsableProjects } from './browsable';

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

test('only projects with table browsing count as databases', () => {
  expect(browsableProjects(tree(true, false, true)).map((project) => project.id)).toEqual([1, 3]);
});

test('before the tree has loaded there are none', () => {
  expect(browsableProjects(undefined)).toEqual([]);
});
