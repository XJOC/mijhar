import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { fetchLogAround, fetchLogGroups, fetchLogRuns, logKeys, type LogFilters, type LogPageParams } from '../../../api/queryLog';

// The log moves while the admin reads it, so it is read again sooner than a dashboard's figures.
const FRESH_MS = 30_000;

/** The groups and the counts of the filter menus. The old counts stay while new ones are on their way. */
export function useLogGroups(filters: LogFilters, enabled: boolean) {
  return useQuery({
    queryKey: logKeys.groups(filters),
    queryFn: ({ signal }) => fetchLogGroups(filters, signal),
    enabled,
    staleTime: FRESH_MS,
    placeholderData: keepPreviousData,
  });
}

export function useLogRuns(params: LogPageParams, enabled: boolean) {
  return useQuery({ queryKey: logKeys.runs(params), queryFn: ({ signal }) => fetchLogRuns(params, signal), enabled, staleTime: FRESH_MS });
}

export function useRunAround(id: number) {
  return useQuery({ queryKey: logKeys.around(id), queryFn: ({ signal }) => fetchLogAround(id, signal), staleTime: FRESH_MS });
}
