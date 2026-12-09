import { matchPath } from 'react-router';

import type { MessageKey } from '../../i18n';

export interface SettingsItem {
  to: string;
  label: MessageKey;
}

export interface SettingsGroup {
  /** The group's heading; the first group of the design has none and is built later. */
  label: MessageKey;
  items: readonly SettingsItem[];
}

// An item appears when its feature is built (docs/design/navigation.md,
// Settings): general, identity, reports, alerts and the query log are not yet.
export const SETTINGS_MENU: readonly SettingsGroup[] = [
  {
    label: 'settings.group_people',
    items: [
      { to: '/settings/people', label: 'admin.users' },
      { to: '/settings/permissions', label: 'admin.permissions' },
    ],
  },
  { label: 'settings.group_data', items: [{ to: '/settings/databases', label: 'admin.projects' }] },
  { label: 'settings.group_sharing', items: [{ to: '/settings/public-links', label: 'admin.public_links' }] },
];

/** The item whose page this is, a database's own page included. */
export function settingsItemOf(pathname: string): SettingsItem | undefined {
  return SETTINGS_MENU.flatMap((group) => group.items).find(
    (item) => matchPath({ path: item.to, end: false }, pathname) !== null,
  );
}
