import { matchPath } from 'react-router';

import type { MessageKey } from '../../i18n';

export interface SettingsItem {
  to: string;
  label: MessageKey;
}

export interface SettingsGroup {
  /** The group's heading; the first group has none, so "عام" is not stuttered under a heading of the same word. */
  label: MessageKey | null;
  items: readonly SettingsItem[];
}

// An item appears when its feature is built (docs/design/navigation.md,
// Settings).
export const SETTINGS_MENU: readonly SettingsGroup[] = [
  {
    label: null,
    items: [
      { to: '/settings/general', label: 'settings.general' },
      { to: '/settings/identity', label: 'identity.title' },
    ],
  },
  {
    label: 'settings.group_people',
    items: [
      { to: '/settings/people', label: 'admin.users' },
      { to: '/settings/roles', label: 'admin.roles' },
      { to: '/settings/permissions', label: 'admin.permissions' },
    ],
  },
  { label: 'settings.group_data', items: [{ to: '/settings/databases', label: 'admin.projects' }] },
  {
    label: 'settings.group_sharing',
    items: [
      { to: '/settings/public-links', label: 'admin.public_links' },
      { to: '/settings/reports', label: 'admin.reports' },
      { to: '/settings/alerts', label: 'admin.alerts' },
      { to: '/settings/query-log', label: 'admin.query_log' },
    ],
  },
];

/** The item whose page this is, a database's own page included. */
export function settingsItemOf(pathname: string): SettingsItem | undefined {
  return SETTINGS_MENU.flatMap((group) => group.items).find(
    (item) => matchPath({ path: item.to, end: false }, pathname) !== null,
  );
}

// These pages draw their own header: an editor its breadcrumb, an email
// preview its bar, the identity screen its headline. The settings trail would
// be a second one.
const OWN_HEADER = [
  '/settings/identity',
  '/settings/roles/new',
  '/settings/roles/:id',
  '/settings/alerts/new',
  '/settings/alerts/:id/edit',
  '/settings/alerts/:id/message',
  '/settings/reports/new',
  '/settings/reports/:id/edit',
  '/settings/reports/:id/message',
  '/settings/reports/:id/runs/:runId',
  '/settings/query-log',
];

export function hasOwnHeader(pathname: string): boolean {
  return OWN_HEADER.some((pattern) => matchPath(pattern, pathname) !== null);
}
