import { apiGet, apiPost, apiSend } from './client';
import type { CreatedPublicLink, FilterValues, NewPublicLink, PublicDashboard, PublicLink, QueryResult } from './types';

/** Every list of links starts with this key, so one prefix reaches the lists of all dashboards. */
export const PUBLIC_LINKS_KEY = ['public-links'] as const;

/** The links of one dashboard, or of all of them (the Admin list). */
export function publicLinksKey(dashboardId: number | null) {
  return [...PUBLIC_LINKS_KEY, dashboardId ?? 'all'] as const;
}

export function fetchPublicLinks(dashboardId: number | null, signal?: AbortSignal): Promise<PublicLink[]> {
  const query = dashboardId === null ? '' : `?dashboard_id=${String(dashboardId)}`;
  return apiGet<PublicLink[]>(`/admin/public-links${query}`, signal);
}

/** The only reply that carries the token: the caller shows it once and keeps it nowhere. */
export async function createPublicLink(dashboardId: number, filters: FilterValues): Promise<CreatedPublicLink> {
  const created = await apiSend<CreatedPublicLink>('POST', `/admin/dashboards/${String(dashboardId)}/public-links`, { filters } satisfies NewPublicLink);
  if (created === null) {
    throw new Error('the server created a link and sent no body');
  }
  return created;
}

export function revokePublicLink(id: number): Promise<unknown> {
  return apiSend('DELETE', `/admin/public-links/${String(id)}`);
}

export function publicDashboardKey(token: string) {
  return ['public', token] as const;
}

export function fetchPublicDashboard(token: string, signal?: AbortSignal): Promise<PublicDashboard> {
  return apiGet<PublicDashboard>(`/public/${token}`, signal);
}

/** The run has no body to send: the link's saved filters are the only ones the server uses. */
export function runPublicWidget(token: string, widgetId: number, signal?: AbortSignal): Promise<QueryResult> {
  return apiPost<QueryResult>(`/public/${token}/widgets/${String(widgetId)}/run`, {}, signal);
}
