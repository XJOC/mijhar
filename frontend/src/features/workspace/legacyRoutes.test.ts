import { matchPath } from 'react-router';
import { expect, test } from 'vitest';

import { LEGACY_ROUTES } from './legacyRoutes';

/** Where an old address goes. The router matches the decoded path, so the test does too. */
function target(path: string): string | null {
  for (const route of LEGACY_ROUTES) {
    const match = matchPath(`/${route.from}`, decodeURIComponent(path));
    if (match !== null) {
      return route.to(match.params);
    }
  }
  return null;
}

test('every old admin address goes to its place under settings or dashboards', () => {
  expect(target('/admin')).toBe('/settings/identity');
  expect(target('/settings/general')).toBe('/settings/identity');
  expect(target('/admin/users')).toBe('/settings/people');
  expect(target('/admin/projects')).toBe('/settings/databases');
  expect(target('/admin/projects/3')).toBe('/settings/databases/3');
  expect(target('/admin/permissions')).toBe('/settings/people');
  expect(target('/admin/public-links')).toBe('/settings/public-links');
  expect(target('/admin/query-log')).toBe('/settings/query-log');
  expect(target('/admin/dashboards')).toBe('/');
});

test('the three pages of people, roles and permissions are views of one', () => {
  expect(target('/settings/permissions')).toBe('/settings/people');
  expect(target('/settings/roles')).toBe('/settings/people/roles');
  expect(target('/settings/roles/new')).toBe('/settings/people/roles/new');
  expect(target('/settings/roles/4')).toBe('/settings/people/roles/4');
});

test('the alert addresses move under settings', () => {
  expect(target('/admin/alerts')).toBe('/settings/alerts');
  expect(target('/admin/alerts/new')).toBe('/settings/alerts/new');
  expect(target('/admin/alerts/4')).toBe('/settings/alerts/4');
  expect(target('/admin/alerts/4/edit')).toBe('/settings/alerts/4/edit');
  expect(target('/admin/alerts/4/message')).toBe('/settings/alerts/4/message');
});

test('the editor addresses move to the dashboard and its cards', () => {
  expect(target('/admin/dashboards/7')).toBe('/dashboards/7/edit');
  expect(target('/admin/dashboards/7/widgets/new')).toBe('/dashboards/7/cards/new');
  expect(target('/admin/widgets/12')).toBe('/cards/12/edit');
});

test('the table explorer addresses move under data, a table name staying encoded', () => {
  expect(target('/projects/2/tables')).toBe('/data/2');
  expect(target('/projects/2/tables/orders')).toBe('/data/2/orders');
  expect(target('/projects/2/tables/order%20items')).toBe('/data/2/order%20items');
});

test('an address the table does not hold goes nowhere', () => {
  expect(target('/admin/nothing')).toBeNull();
  expect(target('/projects/2')).toBeNull();
});
