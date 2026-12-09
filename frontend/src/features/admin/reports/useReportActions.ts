import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createReport, deleteReport, REPORT_LIST_KEY, REPORTS_KEY, sendReport, updateReport, type ReportBody } from '../../../api/reports';
import type { ReportSchedule } from '../../../api/types';

/** Every change to a report refetches what shows it. `onRemoved` leaves the deleted report's page. */
export function useReportActions(onRemoved?: () => void) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: REPORTS_KEY });
  return {
    create: useMutation({ mutationFn: (body: ReportBody) => createReport(body), onSuccess: refresh }),
    update: useMutation({ mutationFn: ({ id, body }: { id: number; body: ReportBody }) => updateReport(id, body), onSuccess: refresh }),
    send: useMutation({ mutationFn: (id: number) => sendReport(id), onSuccess: refresh }),
    remove: useMutation({
      mutationFn: (id: number) => deleteReport(id),
      onSuccess: (_, id) => {
        // The list drops it at once, so the page never selects it again as its first row.
        queryClient.setQueryData<ReportSchedule[]>(REPORT_LIST_KEY, (list) => list?.filter((report) => report.id !== id));
        onRemoved?.();
        // Only the list is asked again: the deleted report's own page is still closing, and would answer 404.
        return queryClient.invalidateQueries({ queryKey: REPORT_LIST_KEY });
      },
    }),
  };
}

export type ReportActions = ReturnType<typeof useReportActions>;
