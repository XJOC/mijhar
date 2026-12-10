import { expect, test } from 'vitest';

import { hasOwnHeader, SETTINGS_MENU, settingsItemOf } from './settingsPages';

test('a settings page is found by its address, a database page under databases', () => {
  expect(settingsItemOf('/settings/people')?.label).toBe('admin.users');
  expect(settingsItemOf('/settings/databases')?.label).toBe('admin.projects');
  expect(settingsItemOf('/settings/databases/7')?.label).toBe('admin.projects');
  expect(settingsItemOf('/settings/public-links')?.label).toBe('admin.public_links');
});

test('general is the first item', () => {
  expect(settingsItemOf('/settings/general')?.label).toBe('settings.general');
});

test('identity sits beside general, and draws its own headline', () => {
  expect(settingsItemOf('/settings/identity')?.label).toBe('identity.title');
  expect(hasOwnHeader('/settings/identity')).toBe(true);
});

test('an address with no item names none', () => {
  expect(settingsItemOf('/settings/nowhere')).toBeUndefined();
  expect(settingsItemOf('/dashboards')).toBeUndefined();
});

test('alerts are a settings page, their list and inspector too', () => {
  expect(settingsItemOf('/settings/alerts')?.label).toBe('admin.alerts');
  expect(settingsItemOf('/settings/alerts/4')?.label).toBe('admin.alerts');
});

test('the alert editor and the email preview carry their own header', () => {
  expect(hasOwnHeader('/settings/alerts/new')).toBe(true);
  expect(hasOwnHeader('/settings/alerts/4/edit')).toBe(true);
  expect(hasOwnHeader('/settings/alerts/4/message')).toBe(true);
  expect(hasOwnHeader('/settings/alerts')).toBe(false);
  expect(hasOwnHeader('/settings/alerts/4')).toBe(false);
  expect(hasOwnHeader('/settings/people')).toBe(false);
});

test('scheduled reports sit before alerts, and their editor and messages carry their own header', () => {
  const sharing = SETTINGS_MENU.find((group) => group.label === 'settings.group_sharing')?.items.map((item) => item.label);
  expect(sharing).toEqual(['admin.public_links', 'admin.reports', 'admin.alerts', 'admin.query_log']);
  expect(settingsItemOf('/settings/reports/4')?.label).toBe('admin.reports');
  for (const path of ['/settings/reports/new', '/settings/reports/4/edit', '/settings/reports/4/message', '/settings/reports/4/runs/9']) {
    expect(hasOwnHeader(path)).toBe(true);
  }
  expect(hasOwnHeader('/settings/reports/4')).toBe(false);
});

test('the query log is the last sharing page and carries its own header', () => {
  expect(settingsItemOf('/settings/query-log')?.label).toBe('admin.query_log');
  expect(hasOwnHeader('/settings/query-log')).toBe(true);
});
