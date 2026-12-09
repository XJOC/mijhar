import { expect, test } from 'vitest';

import { settingsItemOf } from './settingsPages';

test('a settings page is found by its address, a database page under databases', () => {
  expect(settingsItemOf('/settings/people')?.label).toBe('admin.users');
  expect(settingsItemOf('/settings/databases')?.label).toBe('admin.projects');
  expect(settingsItemOf('/settings/databases/7')?.label).toBe('admin.projects');
  expect(settingsItemOf('/settings/public-links')?.label).toBe('admin.public_links');
});

test('an address with no item names none', () => {
  expect(settingsItemOf('/settings/general')).toBeUndefined();
  expect(settingsItemOf('/dashboards')).toBeUndefined();
});
