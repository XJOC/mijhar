import { expect, test } from 'vitest';

import type { WorkspaceFolder } from '../../api/types';
import { allDashboards, dashboardCount, filterProjects, findDashboard, findFolder, folderPaths, holdsOpenDashboard, openPath, pathName, traces } from './treeModel';

const SHOWN = { card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

function folder(id: number, name: string, folders: WorkspaceFolder[] = [], titles: string[] = []): WorkspaceFolder {
  return { id, name, path_only: false, folders, dashboards: titles.map((title, index) => ({ id: id * 100 + index, title, ...SHOWN })) };
}

// Shop holds Sales (which holds North, which holds Riyadh) and Ops; Warehouse holds Stock.
const projects = [
  folder(1, 'Shop', [folder(10, 'Sales', [folder(12, 'North', [folder(13, 'Riyadh', [], ['City sales'])])], ['Monthly sales', 'Campaigns']), folder(11, 'Ops', [], ['Shipping'])], ['Overview']),
  folder(2, 'Warehouse', [folder(20, 'Stock', [], ['Moves'])]),
];

const NONE = { dashboardId: null, folderId: null };

test('every folder has a path from its project, a folder before what is in it', () => {
  expect(folderPaths(projects).map(pathName)).toEqual([
    'Shop',
    'Shop › Sales',
    'Shop › Sales › North',
    'Shop › Sales › North › Riyadh',
    'Shop › Ops',
    'Warehouse',
    'Warehouse › Stock',
  ]);
});

test('a folder and a dashboard are found at any depth, with the way to them', () => {
  expect(findFolder(projects, 13)?.map((item) => item.id)).toEqual([1, 10, 12, 13]);
  expect(findFolder(projects, 99)).toBeNull();
  expect(findDashboard(projects, 1300)?.path.map((item) => item.id)).toEqual([1, 10, 12, 13]);
  expect(findDashboard(projects, 100)?.path.map((item) => item.id)).toEqual([1]);
  expect(findDashboard(projects, 5)).toBeNull();
});

test('the dashboards are listed folder by folder, and counted with what is under them', () => {
  expect(allDashboards(projects).map((placed) => placed.dashboard.title)).toEqual(['Overview', 'Monthly sales', 'Campaigns', 'City sales', 'Shipping', 'Moves']);
  expect(dashboardCount(projects[0] as WorkspaceFolder)).toBe(5);
  expect(dashboardCount(projects[1] as WorkspaceFolder)).toBe(1);
});

test('the tree starts open down to the open dashboard or folder, and nowhere else', () => {
  expect(openPath(projects, { ...NONE, dashboardId: 1300 })).toEqual(new Set([1, 10, 12, 13]));
  expect(openPath(projects, { ...NONE, folderId: 12 })).toEqual(new Set([1, 10, 12]));
  expect(openPath(projects, { ...NONE, folderId: 20 })).toEqual(new Set([2, 20]));
  expect(openPath(projects, { ...NONE, dashboardId: 99 })).toEqual(new Set());
  expect(openPath(projects, NONE)).toEqual(new Set());
});

test('a folder lists its dashboards only while one of them is open', () => {
  const sales = (projects[0] as WorkspaceFolder).folders[0] as WorkspaceFolder;
  expect(holdsOpenDashboard(sales, 1000)).toBe(true);
  expect(holdsOpenDashboard(sales, 1300)).toBe(false);
  expect(holdsOpenDashboard(sales, null)).toBe(false);
});

test('an empty filter keeps everything', () => {
  expect(filterProjects(projects, '  ')).toEqual(projects);
});

test('a folder that matches keeps all that is in it, and the folders above it only lead there', () => {
  expect(filterProjects(projects, 'ware')).toEqual([projects[1]]);
  const [shop] = filterProjects(projects, 'north');
  expect(shop?.dashboards).toEqual([]);
  expect(folderPaths([shop as WorkspaceFolder]).map(pathName)).toEqual(['Shop', 'Shop › Sales', 'Shop › Sales › North', 'Shop › Sales › North › Riyadh']);
});

test('a dashboard that matches deep down keeps its folders and drops the rest', () => {
  const [kept] = filterProjects(projects, 'city');
  expect(allDashboards([kept as WorkspaceFolder]).map((placed) => placed.dashboard.title)).toEqual(['City sales']);
  expect(kept?.folders.map((item) => item.name)).toEqual(['Sales']);
});

test('nothing matching leaves nothing', () => {
  expect(filterProjects(projects, 'zzz')).toEqual([]);
});

test('the path is drawn on the rows before the open one and on it, not after', () => {
  expect(traces(4, 2)).toEqual(['pre', 'pre', 'on', 'none']);
  expect(traces(3, -1)).toEqual(['none', 'none', 'none']);
});
