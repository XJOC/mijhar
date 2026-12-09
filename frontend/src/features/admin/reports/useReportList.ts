import { useQuery } from '@tanstack/react-query';

import { fetchReports, REPORT_LIST_KEY } from '../../../api/reports';
import { runInFlight } from './reportStatus';

/** How often the screens ask again while a send is running. */
export const SENDING_POLL_MS = 3000;

/** Every report: the settings page's list and a dashboard's menu read the same cache. */
export function useReportList() {
  return useQuery({
    queryKey: REPORT_LIST_KEY,
    queryFn: ({ signal }) => fetchReports(signal),
    refetchInterval: (query) => (query.state.data?.some((report) => runInFlight(report.last_run, new Date())) === true ? SENDING_POLL_MS : false),
  });
}
