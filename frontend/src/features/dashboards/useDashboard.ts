import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { DashboardView } from '../../api/types';

export function dashboardQueryKey(id: number) {
  return ['dashboards', id] as const;
}

/** A peek is cached on its own, so reading a dashboard for the browse pages never stands in for opening it. */
export function peekQueryKey(id: number) {
  return [...dashboardQueryKey(id), 'peek'] as const;
}

/** `?peek=1` reads without the server noting the dashboard in "recently opened". */
export function dashboardPath(id: number, peek: boolean): string {
  return `/dashboards/${String(id)}${peek ? '?peek=1' : ''}`;
}

export function peekDashboard(id: number, signal?: AbortSignal): Promise<DashboardView> {
  return apiGet<DashboardView>(dashboardPath(id, true), signal);
}

export function readDashboard(id: number, signal: AbortSignal): Promise<DashboardView> {
  return apiGet<DashboardView>(dashboardPath(id, false), signal);
}

export function useDashboard(id: number, enabled = true) {
  return useQuery({
    queryKey: dashboardQueryKey(id),
    queryFn: ({ signal }) => readDashboard(id, signal),
    enabled,
  });
}

export function usePeekDashboard(id: number, enabled = true) {
  return useQuery({
    queryKey: peekQueryKey(id),
    queryFn: ({ signal }) => peekDashboard(id, signal),
    enabled,
  });
}
