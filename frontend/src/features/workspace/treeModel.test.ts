import { expect, test } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import { defaultOpen, filterProjects, folderKey, projectKey, traces } from './treeModel';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

function project(id: number, name: string, folders: Array<[number, string, string[]]>): WorkspaceProject {
  return {
    id,
    name,
    slug: `p${String(id)}`,
    can_browse_tables: true,
    folders: folders.map(([folderId, folderName, titles]) => ({
      id: folderId,
      name: folderName,
      dashboards: titles.map((title, index) => ({ id: folderId * 100 + index, title, ...SHOWN })),
    })),
  };
}

const projects = [
  project(1, 'Shop', [[10, 'Sales', ['Monthly sales', 'Campaigns']], [11, 'Ops', ['Shipping']]]),
  project(2, 'Warehouse', [[20, 'Stock', ['Moves']]]),
];

test('only the project and folder of the open dashboard start open', () => {
  expect(defaultOpen(projects, 1000)).toEqual(new Set([projectKey(1), folderKey(10)]));
  expect(defaultOpen(projects, 2000)).toEqual(new Set([projectKey(2), folderKey(20)]));
  expect(defaultOpen(projects, 99)).toEqual(new Set());
  expect(defaultOpen(projects, null)).toEqual(new Set());
});

test('an empty filter keeps everything', () => {
  expect(filterProjects(projects, '  ')).toEqual(projects);
});

test('a project that matches keeps all of its dashboards', () => {
  expect(filterProjects(projects, 'ware')).toEqual([projects[1]]);
});

test('a dashboard that matches keeps its folder and project, and drops the rest', () => {
  const [kept] = filterProjects(projects, 'ship');
  expect(kept?.name).toBe('Shop');
  expect(kept?.folders.map((folder) => folder.name)).toEqual(['Ops']);
  expect(kept?.folders[0]?.dashboards.map((d) => d.title)).toEqual(['Shipping']);
});

test('nothing matching leaves nothing', () => {
  expect(filterProjects(projects, 'zzz')).toEqual([]);
});

test('the path is drawn on the rows before the open one and on it, not after', () => {
  expect(traces(4, 2)).toEqual(['pre', 'pre', 'on', 'none']);
  expect(traces(3, -1)).toEqual(['none', 'none', 'none']);
});
