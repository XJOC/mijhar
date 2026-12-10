import type { Params } from 'react-router';

export interface LegacyRoute {
  /** The old pattern, relative to the root. */
  from: string;
  to: (params: Params) => string;
}

const id = (params: Params) => encodeURIComponent(params.id ?? '');

// docs/design/navigation.md, Routes and redirects.
export const LEGACY_ROUTES: readonly LegacyRoute[] = [
  { from: 'admin', to: () => '/settings/identity' },
  { from: 'settings/general', to: () => '/settings/identity' },
  { from: 'admin/users', to: () => '/settings/people' },
  { from: 'admin/projects', to: () => '/settings/databases' },
  { from: 'admin/projects/:id', to: (params) => `/settings/databases/${id(params)}` },
  { from: 'admin/permissions', to: () => '/settings/people' },
  { from: 'settings/permissions', to: () => '/settings/people' },
  { from: 'settings/roles', to: () => '/settings/people/roles' },
  { from: 'settings/roles/new', to: () => '/settings/people/roles/new' },
  { from: 'settings/roles/:id', to: (params) => `/settings/people/roles/${id(params)}` },
  { from: 'admin/public-links', to: () => '/settings/public-links' },
  { from: 'admin/query-log', to: () => '/settings/query-log' },
  { from: 'admin/alerts', to: () => '/settings/alerts' },
  { from: 'admin/alerts/new', to: () => '/settings/alerts/new' },
  { from: 'admin/alerts/:id', to: (params) => `/settings/alerts/${id(params)}` },
  { from: 'admin/alerts/:id/edit', to: (params) => `/settings/alerts/${id(params)}/edit` },
  { from: 'admin/alerts/:id/message', to: (params) => `/settings/alerts/${id(params)}/message` },
  { from: 'admin/dashboards', to: () => '/' },
  { from: 'admin/dashboards/:id', to: (params) => `/dashboards/${id(params)}/edit` },
  { from: 'admin/dashboards/:id/widgets/new', to: (params) => `/dashboards/${id(params)}/cards/new` },
  { from: 'admin/widgets/:id', to: (params) => `/cards/${id(params)}/edit` },
  { from: 'projects/:id/tables', to: (params) => `/data/${id(params)}` },
  { from: 'projects/:id/tables/:table', to: (params) => `/data/${id(params)}/${encodeURIComponent(params.table ?? '')}` },
];
