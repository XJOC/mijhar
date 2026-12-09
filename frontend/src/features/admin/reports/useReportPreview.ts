import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import { previewReport, REPORTS_KEY, type ReportBody } from '../../../api/reports';
import { PREVIEW_DELAY_MS, useDebouncedValue } from '../alerts/useDebouncedValue';

/** The recipients and the paused flag change nothing in the message, so they are neither sent nor waited for. */
export function previewBody(body: ReportBody): ReportBody {
  return { ...body, recipients: [], paused: false };
}

/**
 * The email for a draft. It runs every card of the report, so it is asked for only after what the message is
 * made of has held still for 800 ms; the previous answer stays until the next arrives.
 */
export function useReportPreview(body: ReportBody | null) {
  const key = body === null ? null : JSON.stringify(previewBody(body));
  const settledKey = useDebouncedValue(key, PREVIEW_DELAY_MS);
  const settled = body !== null && settledKey === key ? previewBody(body) : null;
  const query = useQuery({
    queryKey: [...REPORTS_KEY, 'preview', settledKey],
    queryFn: settled === null ? skipToken : ({ signal }) => previewReport(settled, signal),
    placeholderData: keepPreviousData,
  });
  return { query, waiting: key !== settledKey, idle: body === null };
}
