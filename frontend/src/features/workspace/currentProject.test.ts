import { expect, test } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import { findDashboard, routePlace } from './currentProject';

function project(id: number, dashboards: number[]): WorkspaceProject {
  return {
    id,
    name: `p${String(id)}`,
    slug: `p${String(id)}`,
    can_browse_tables: false,
    folders: [{ id: id * 10, name: 'f', dashboards: dashboards.map((d) => ({ id: d, title: `d${String(d)}`, card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] })) }],
  };
}

const projects = [project(1, [11, 12]), project(2, [21])];

test('the dashboard page, its rows, its editor and both card editors name the dashboard', () => {
  expect(routePlace('/dashboards/21', '')).toEqual({ dashboardId: 21, projectId: null, table: null, browseProjectId: null, folderId: null });
  expect(routePlace('/dashboards/21/rows', '')).toEqual({ dashboardId: 21, projectId: null, table: null, browseProjectId: null, folderId: null });
  expect(routePlace('/dashboards/21/edit', '')).toEqual({ dashboardId: 21, projectId: null, table: null, browseProjectId: null, folderId: null });
  expect(routePlace('/dashboards/21/cards/new', '')).toEqual({ dashboardId: 21, projectId: null, table: null, browseProjectId: null, folderId: null });
  expect(routePlace('/cards/5/edit', '?dashboard=21')).toEqual({ dashboardId: 21, projectId: null, table: null, browseProjectId: null, folderId: null });
});

test('a card editor without a valid dashboard in its query names none', () => {
  expect(routePlace('/cards/5/edit', '').dashboardId).toBeNull();
  for (const value of ['abc', '0', '-1', '1.5']) {
    expect(routePlace('/cards/5/edit', `?dashboard=${value}`).dashboardId).toBeNull();
  }
});

test('the dashboard query counts on the card editor only', () => {
  expect(routePlace('/settings/people', '?dashboard=21')).toEqual({ dashboardId: null, projectId: null, table: null, browseProjectId: null, folderId: null });
});

test('a table page names its database, and so does the editor opened from a table', () => {
  expect(routePlace('/data/3/orders', '')).toEqual({ dashboardId: null, projectId: 3, table: 'orders', browseProjectId: null, folderId: null });
  expect(routePlace('/editor/new', '?project=3&table=orders')).toEqual({ dashboardId: null, projectId: 3, table: null, browseProjectId: null, folderId: null });
});

test('a project page and a folder page name their own ids', () => {
  expect(routePlace('/projects/4', '')).toMatchObject({ browseProjectId: 4, folderId: null });
  expect(routePlace('/folders/9', '')).toMatchObject({ browseProjectId: null, folderId: 9 });
  expect(routePlace('/folders/x', '').folderId).toBeNull();
});

test('a table name is read decoded', () => {
  expect(routePlace('/data/3/order%20items', '').table).toBe('order items');
});

test('a dashboard is found with its folder', () => {
  expect(findDashboard(projects, 12)?.folder.id).toBe(10);
  expect(findDashboard(projects, 5)).toBeNull();
});
