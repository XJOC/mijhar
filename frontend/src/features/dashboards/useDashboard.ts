import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { DashboardView } from '../../api/types';

export function dashboardQueryKey(id: number) {
  return ['dashboards', id] as const;
}

export function useDashboard(id: number, enabled = true) {
  return useQuery({
    queryKey: dashboardQueryKey(id),
    queryFn: ({ signal }) => apiGet<DashboardView>(`/dashboards/${String(id)}`, signal),
    enabled,
  });
}
