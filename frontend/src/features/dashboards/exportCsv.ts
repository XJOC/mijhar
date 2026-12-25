import { apiDownload, apiGet } from '../../api/client';
import { queryClient } from '../../api/queryClient';
import { accessDenied, accessKey, currentAccessKey, subscribeAccess } from '../../api/session';
import type { FilterValues, Me, RowsRequest, RunRequest, Widget } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';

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

type FileRequest = (signal: AbortSignal) => Promise<{ blob: Blob; headers: Headers }>;

export async function downloadFile(name: string, request: FileRequest, cancel?: AbortSignal): Promise<Headers> {
  const user = queryClient.getQueryData<Me>(ME_QUERY_KEY);
  if (!user?.access_revision || accessDenied()) throw new DOMException('Session unavailable', 'AbortError');
  const original = accessKey(user);

  // A change and reversal between two awaits must still invalidate the file.
  const session = new AbortController();
  const signal = cancel ? AbortSignal.any([session.signal, cancel]) : session.signal;
  const check = () => {
    if (accessDenied() || currentAccessKey(queryClient) !== original) session.abort();
  };
  const unsubscribe = queryClient.getQueryCache().subscribe(check);
  const stopWatching = subscribeAccess(check);
  try {
    signal.throwIfAborted();
    const { blob, headers } = await request(signal);
    signal.throwIfAborted();
    const fresh = await apiGet<Me>('/auth/me', signal);
    signal.throwIfAborted();
    if (accessKey(fresh) !== original) {
      queryClient.setQueryData(ME_QUERY_KEY, fresh);
      throw new DOMException('Session changed', 'AbortError');
    }
    saveBlob(blob, name);
    return headers;
  } catch (error) {
    // A late authorization error must not affect a replacement session.
    signal.throwIfAborted();
    throw error;
  } finally {
    unsubscribe();
    stopWatching();
  }
}

export async function downloadCsv(name: string, request: FileRequest, cancel?: AbortSignal): Promise<ExportSummary> {
  return readExportHeaders(await downloadFile(name, request, cancel));
}

type CsvCard = Pick<Widget, 'id' | 'title'>;

export function exportWidgetCsv(widget: CsvCard, filters: FilterValues, signal: AbortSignal): Promise<ExportSummary> {
  return downloadCsv(
    csvFileName(widget.title, widget.id),
    (active) => apiDownload(`/widgets/${String(widget.id)}/export.csv`, { filters } satisfies RunRequest, active),
    signal,
  );
}

/** The rows behind a clicked mark up to the project limit, including rows beyond the current page. */
export function exportRowsCsv(widget: CsvCard, filters: FilterValues, mark: Pick<RowsRequest, 'by' | 'split'>, signal: AbortSignal): Promise<ExportSummary> {
  return downloadCsv(
    csvFileName([widget.title, mark.by.value, ...(mark.split === undefined ? [] : [mark.split.value])].join(' '), widget.id),
    (active) => apiDownload(`/widgets/${String(widget.id)}/rows.csv`, { filters, ...mark } satisfies RowsRequest, active),
    signal,
  );
}
