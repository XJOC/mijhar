import { apiDownload } from '../../api/client';
import type { PreviewSqlBody, QueryResult, RunRequest } from '../../api/types';
import { downloadFile, exportFileName, readExportHeaders, type ExportSummary } from '../dashboards/exportCsv';
import type { FileFormat } from '../export/receipt';
import { resultToRecords } from './records';

export type ResultFormat = Exclude<FileFormat, 'pdf'>;

/** Where the files of a shown result come from: the run's own query, asked again. */
export interface ResultFiles {
  /** The address without its format: `/questions/7/export`. */
  path: string;
  body: RunRequest | PreviewSqlBody;
  formats: readonly ResultFormat[];
  /** The most rows the screen was given, when the files hold the rest too; null when both have the same limit. */
  screenCap: number | null;
}

/** The files beside a run's address. A dashboard's card has no JSON (PROJECT_PLAN.md section 8). */
export function filesOf(runPath: string, body: RunRequest | PreviewSqlBody, screenCap: number | null = null): ResultFiles {
  return {
    path: `${runPath.replace(/\/run$/, '')}/export`,
    body,
    formats: runPath.startsWith('/widgets/') ? ['xlsx', 'csv'] : ['xlsx', 'csv', 'json'],
    screenCap,
  };
}

/** Named by the title, which a new question may not have yet. */
export function resultFileName(title: string, format: ResultFormat): string {
  return exportFileName(title, 'results', format);
}

/** The server sends a run's shape, each column named once; the file names it in every row. */
async function recordsFile(blob: Blob): Promise<Blob> {
  const result = JSON.parse(await blob.text()) as QueryResult;
  return new Blob([resultToRecords(result)], { type: 'application/json' });
}

export async function downloadResult({ path, body }: ResultFiles, format: ResultFormat, name: string, signal: AbortSignal): Promise<ExportSummary> {
  const headers = await downloadFile(
    name,
    async (active) => {
      const file = await apiDownload(`${path}.${format}`, body, active);
      return format === 'json' ? { ...file, blob: await recordsFile(file.blob) } : file;
    },
    signal,
  );
  return readExportHeaders(headers);
}
