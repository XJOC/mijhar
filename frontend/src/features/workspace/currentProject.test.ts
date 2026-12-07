import { expect, test } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import { findDashboard, pickProject, projectLanding } from './currentProject';

function project(id: number, dashboards: number[], tables = false): WorkspaceProject {
  return {
    id,
    name: `p${String(id)}`,
    slug: `p${String(id)}`,
    can_browse_tables: tables,
    folders: [{ id: id * 10, name: 'f', dashboards: dashboards.map((d) => ({ id: d, title: `d${String(d)}` })) }],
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

test('a dashboard is found with its folder', () => {
  expect(findDashboard(projects, 12)?.folder.id).toBe(10);
  expect(findDashboard(projects, 5)).toBeNull();
});

test('picking a project lands on its first dashboard, else its tables', () => {
  expect(projectLanding(project(1, [11, 12]))).toBe('/dashboards/11');
  expect(projectLanding(project(3, [], true))).toBe('/projects/3/tables');
  expect(projectLanding(project(4, []))).toBeNull();
});
