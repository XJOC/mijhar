import { expect, test } from 'vitest';

import { hasOwnHeader, settingsItemOf } from './settingsPages';

test('a settings page is found by its address, a database page under databases', () => {
  expect(settingsItemOf('/settings/people')?.label).toBe('admin.users');
  expect(settingsItemOf('/settings/databases')?.label).toBe('admin.projects');
  expect(settingsItemOf('/settings/databases/7')?.label).toBe('admin.projects');
  expect(settingsItemOf('/settings/public-links')?.label).toBe('admin.public_links');
});

test('general is the first item', () => {
  expect(settingsItemOf('/settings/general')?.label).toBe('settings.general');
});

test('an address with no item names none', () => {
  expect(settingsItemOf('/settings/identity')).toBeUndefined();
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
