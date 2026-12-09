import { apiDownload } from '../../api/client';
import type { FilterValues, RowsBy, RowsRequest, RunRequest, Widget } from '../../api/types';

// Refused in file names on Windows or macOS.
const UNSAFE_FILE_CHARS = '\\/:*?"<>|';

/** What the export headers say about the file (PROJECT_PLAN.md section 7, item 8). */
export interface ExportSummary {
  truncated: boolean;
  /** Rows in the file, or null when the header is missing or not a whole number. */
  rowCount: number | null;
}

/** A file name from a title, with characters file systems refuse replaced by a dash; `fallback` stands in for an empty title. */
export function exportFileName(title: string, fallback: string, extension: string): string {
  const safe = [...title]
    .map((char) => (char < ' ' || UNSAFE_FILE_CHARS.includes(char) ? '-' : char))
    .join('')
    .trim();
  return `${safe === '' ? fallback : safe}.${extension}`;
}

export function csvFileName(title: string, widgetId: number): string {
  return exportFileName(title, `widget-${String(widgetId)}`, 'csv');
}

export function readExportHeaders(headers: Headers): ExportSummary {
  const raw = headers.get('X-Row-Count');
  const count = raw === null || raw.trim() === '' ? Number.NaN : Number(raw);
  return {
    truncated: headers.get('X-Truncated') === 'true',
    rowCount: Number.isSafeInteger(count) && count >= 0 ? count : null,
  };
}

/** Hands the file to the browser as a download. */
export function saveBlob(blob: Blob, fileName: string): void {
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

/**
 * Fetched rather than linked, so the page can read the cut headers; the file
 * itself holds nothing but the data.
 */
export async function exportWidgetCsv(widget: Widget, filters: FilterValues): Promise<ExportSummary> {
  const { blob, headers } = await apiDownload(
    `/widgets/${String(widget.id)}/export.csv`,
    { filters } satisfies RunRequest,
  );
  saveBlob(blob, csvFileName(widget.title, widget.id));
  return readExportHeaders(headers);
}

/** The rows behind a clicked mark as a file: every row up to the project's limit, not only the ones the page loaded. */
export async function exportRowsCsv(widget: Pick<Widget, 'id' | 'title'>, filters: FilterValues, by: RowsBy): Promise<ExportSummary> {
  const { blob, headers } = await apiDownload(`/widgets/${String(widget.id)}/rows.csv`, { filters, by } satisfies RowsRequest);
  saveBlob(blob, csvFileName(`${widget.title} ${by.value}`, widget.id));
  return readExportHeaders(headers);
}
