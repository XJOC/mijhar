import { matchPath } from 'react-router';

import type { IconName } from '../../components/icons';
import type { MessageKey } from '../../i18n';

export interface SettingsItem {
  to: string;
  label: MessageKey;
  icon: IconName;
}

export interface SettingsGroup {
  /** The group's heading; the first group has none, since it holds the identity alone. */
  label: MessageKey | null;
  items: readonly SettingsItem[];
}

// An item appears when its feature is built (docs/design/navigation.md,
// Settings).
export const SETTINGS_MENU: readonly SettingsGroup[] = [
  {
    label: null,
    items: [{ to: '/settings/identity', label: 'identity.title', icon: 'palette' }],
  },
  {
    label: 'settings.group_people',
    // People, roles and who sees each folder are one page with three views.
    items: [
      { to: '/settings/people', label: 'settings.group_people', icon: 'users' },
      { to: '/settings/sign-in', label: 'signin.title', icon: 'lock' },
    ],
  },
  {
    label: 'settings.group_data',
    items: [
      { to: '/settings/databases', label: 'admin.projects', icon: 'database' },
      { to: '/settings/metabase-layouts', label: 'layouts.menu', icon: 'grid' },
    ],
  },
  {
    label: 'settings.group_sharing',
    items: [
      { to: '/settings/public-links', label: 'admin.public_links', icon: 'link' },
      { to: '/settings/reports', label: 'admin.reports', icon: 'clock' },
      { to: '/settings/alerts', label: 'admin.alerts', icon: 'bell' },
      { to: '/settings/query-log', label: 'admin.query_log', icon: 'bulletList' },
    ],
  },
];

export function isSettingsPath(pathname: string): boolean {
  return matchPath({ path: '/settings', end: false }, pathname) !== null;
}

/** The item whose page this is, a database's own page included. */
export function settingsItemOf(pathname: string): SettingsItem | undefined {
  return SETTINGS_MENU.flatMap((group) => group.items).find(
    (item) => matchPath({ path: item.to, end: false }, pathname) !== null,
  );
}

const UNDER_AN_ITEM = ['/settings/databases/:id', '/settings/databases/:id/fields'];

/** The item's page that this one was opened from, when it is neither that page nor one of its views. */
export function settingsParent(pathname: string): SettingsItem | undefined {
  return UNDER_AN_ITEM.some((pattern) => matchPath(pattern, pathname) !== null) ? settingsItemOf(pathname) : undefined;
}

// These pages draw their own header: an editor its breadcrumb, an email
// preview its bar, the identity screen its headline.
const OWN_HEADER = [
  '/settings/identity',
  '/settings/people/roles/new',
  '/settings/people/roles/:id',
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
