import { expect, test } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import { findDashboard, pickProject, projectLanding, routePlace } from './currentProject';

function project(id: number, dashboards: number[], tables = false): WorkspaceProject {
  return {
    id,
    name: `p${String(id)}`,
    slug: `p${String(id)}`,
    can_browse_tables: tables,
    folders: [{ id: id * 10, name: 'f', dashboards: dashboards.map((d) => ({ id: d, title: `d${String(d)}`, card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] })) }],
  };
}

const projects = [project(1, [11, 12]), project(2, [21], true), project(3, [], true)];

test('the route decides first, then the pick, then the first project', () => {
  expect(pickProject(projects, { dashboardId: 21, projectId: null }, 1)?.id).toBe(2);
  expect(pickProject(projects, { dashboardId: null, projectId: 3 }, 1)?.id).toBe(3);
  expect(pickProject(projects, { dashboardId: null, projectId: null }, 2)?.id).toBe(2);
  expect(pickProject(projects, { dashboardId: 99, projectId: null }, 77)?.id).toBe(1);
  expect(pickProject([], { dashboardId: null, projectId: null }, null)).toBeNull();
});

test('the dashboard page, its editor and both card editors name the dashboard', () => {
  expect(routePlace('/dashboards/21', '')).toEqual({ dashboardId: 21, projectId: null });
  expect(routePlace('/admin/dashboards/21', '')).toEqual({ dashboardId: 21, projectId: null });
  expect(routePlace('/admin/dashboards/21/widgets/new', '')).toEqual({ dashboardId: 21, projectId: null });
  expect(routePlace('/admin/widgets/5', '?dashboard=21')).toEqual({ dashboardId: 21, projectId: null });
});

test('a card editor without a valid dashboard in its query names none', () => {
  expect(routePlace('/admin/widgets/5', '').dashboardId).toBeNull();
  for (const value of ['abc', '0', '-1', '1.5']) {
    expect(routePlace('/admin/widgets/5', `?dashboard=${value}`).dashboardId).toBeNull();
  }
});

test('the dashboard query counts on the card editor only', () => {
  expect(routePlace('/admin/users', '?dashboard=21')).toEqual({ dashboardId: null, projectId: null });
});

test('a table page names its project', () => {
  expect(routePlace('/projects/3/tables/orders', '')).toEqual({ dashboardId: null, projectId: 3 });
});

test("the card editor shows its dashboard's project over the last pick", () => {
  expect(pickProject(projects, routePlace('/admin/widgets/5', '?dashboard=21'), 1)?.id).toBe(2);
});

test('a dashboard is found with its folder', () => {
  expect(findDashboard(projects, 12)?.folder.id).toBe(10);
  expect(findDashboard(projects, 5)).toBeNull();
});

test('picking a project lands on its first dashboard, else its tables', () => {
  expect(projectLanding(project(1, [11, 12]))).toBe('/dashboards/11');
  expect(projectLanding(project(3, [], true))).toBe('/projects/3/tables');
  expect(projectLanding(project(4, []))).toBeNull();
});
