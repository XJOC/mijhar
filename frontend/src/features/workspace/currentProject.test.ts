import { expect, test } from 'vitest';

import { routePlace } from './currentProject';

test('the dashboard page, its rows, its editor and both card editors name the dashboard', () => {
  expect(routePlace('/dashboards/21', '')).toEqual({ dashboardId: 21, projectId: null, table: null, folderId: null });
  expect(routePlace('/dashboards/21/rows', '')).toEqual({ dashboardId: 21, projectId: null, table: null, folderId: null });
  expect(routePlace('/dashboards/21/edit', '')).toEqual({ dashboardId: 21, projectId: null, table: null, folderId: null });
  expect(routePlace('/dashboards/21/cards/new', '')).toEqual({ dashboardId: 21, projectId: null, table: null, folderId: null });
  expect(routePlace('/cards/5/edit', '?dashboard=21')).toEqual({ dashboardId: 21, projectId: null, table: null, folderId: null });
});

test('a card editor without a valid dashboard in its query names none', () => {
  expect(routePlace('/cards/5/edit', '').dashboardId).toBeNull();
  for (const value of ['abc', '0', '-1', '1.5']) {
    expect(routePlace('/cards/5/edit', `?dashboard=${value}`).dashboardId).toBeNull();
  }
});

test('the dashboard query counts on the card editor only', () => {
  expect(routePlace('/settings/people', '?dashboard=21')).toEqual({ dashboardId: null, projectId: null, table: null, folderId: null });
});

test('a table page names its database, and so does the editor opened from a table', () => {
  expect(routePlace('/data/3/orders', '')).toEqual({ dashboardId: null, projectId: 3, table: 'orders', folderId: null });
  expect(routePlace('/editor/new', '?project=3&table=orders')).toEqual({ dashboardId: null, projectId: 3, table: null, folderId: null });
});

test('a folder page names its folder', () => {
  expect(routePlace('/folders/9', '')).toMatchObject({ dashboardId: null, folderId: 9 });
  expect(routePlace('/folders/x', '').folderId).toBeNull();
});

test('a table name is read decoded', () => {
  expect(routePlace('/data/3/order%20items', '').table).toBe('order items');
});
