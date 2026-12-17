import { apiGetFile } from '../../api/client';
import { queryClient } from '../../api/queryClient';
import { csvFileName, downloadCsv, type ExportSummary } from '../dashboards/exportCsv';
import { rowsQueryString, type TableState } from './tableState';
import { tableApiPath } from './useTableRows';

/** The same query string as the page, so the file has the page's sort, search and filter; page and size have no effect. */
export function exportPath(projectId: number, table: string, state: TableState): string {
  return `${tableApiPath(projectId, table)}/export.csv?${rowsQueryString(state)}`;
}

/**
 * The file name from the table name. MySQL refuses empty or blank table
 * names, so the widget-id fallback inside `csvFileName` is never reached.
 */
export function tableCsvName(table: string): string {
  return csvFileName(table, 0);
}

/** Fetched rather than linked, so the page can read the cut headers (PROJECT_PLAN.md section 7, item 8). */
export async function exportTableCsv(projectId: number, table: string, state: TableState): Promise<ExportSummary> {
  const departure = new AbortController();
  const leave = () => departure.abort();
  // Internal navigation detaches the useTableRows observer without firing pagehide.
  const cache = queryClient.getQueryCache();
  const rows = cache.find({ queryKey: ['projects', projectId, 'tables', table, 'rows', rowsQueryString(state)] });
  const unsubscribe = cache.subscribe((event) => {
    if (event.type === 'observerRemoved' && event.query === rows && event.query.getObserversCount() === 0) leave();
  });
  if (typeof window !== 'undefined') window.addEventListener('pagehide', leave);
  try {
    return await downloadCsv(
      tableCsvName(table),
      (signal) => apiGetFile(exportPath(projectId, table, state), signal),
      departure.signal,
    );
  } finally {
    unsubscribe();
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', leave);
  }
}
