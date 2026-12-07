import { apiGetFile } from '../../api/client';
import { csvFileName, readExportHeaders, type ExportSummary } from '../dashboards/exportCsv';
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

// Copied from features/dashboards/exportCsv.ts, which does not export it and
// is outside this track's files.
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoked after the click has been handled; revoking at once can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Fetched rather than linked, so the page can read the cut headers (PROJECT_PLAN.md section 7, item 8). */
export async function exportTableCsv(projectId: number, table: string, state: TableState): Promise<ExportSummary> {
  const { blob, headers } = await apiGetFile(exportPath(projectId, table, state));
  saveBlob(blob, tableCsvName(table));
  return readExportHeaders(headers);
}
