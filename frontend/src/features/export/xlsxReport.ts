import type { ExportReport } from '../../api/types';
import { codeMessage } from '../../api/errors';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import type { ExportOutcome } from './useExportJob';

/** The name of the header a dashboard workbook carries its report in. */
export const REPORT_HEADER = 'X-Export-Report';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function everyEntry<T>(value: unknown, isEntry: (entry: Record<string, unknown>) => entry is Record<string, unknown> & T): value is T[] {
  return Array.isArray(value) && value.every((entry) => isRecord(entry) && isEntry(entry));
}

const isFailed = (e: Record<string, unknown>): e is Record<string, unknown> & ExportReport['failed'][number] => isCount(e.id) && typeof e.title === 'string' && typeof e.code === 'string';
const isCut = (e: Record<string, unknown>): e is Record<string, unknown> & ExportReport['truncated'][number] => isCount(e.id) && typeof e.title === 'string' && isCount(e.rows);

/**
 * What the server says the workbook lacks. A header that is missing or does not
 * read is null, which means the file lost nothing the page can name.
 */
export function readExportReport(headers: Headers): ExportReport | null {
  const raw = headers.get(REPORT_HEADER);
  if (raw === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (isRecord(parsed) && isCount(parsed.sheets) && everyEntry<ExportReport['failed'][number]>(parsed.failed, isFailed) && everyEntry<ExportReport['truncated'][number]>(parsed.truncated, isCut)) {
      return { sheets: parsed.sheets, failed: parsed.failed, truncated: parsed.truncated };
    }
  } catch {
    // A header that is not encoded JSON is as good as none.
  }
  return null;
}

/** One row of the strip's list per card the file lacks or holds only in part, with its cause in words. */
export function lostFromReport(report: ExportReport | null): ExportOutcome['lost'] {
  if (report === null) {
    return [];
  }
  return [
    ...report.failed.map((card) => ({ id: card.id, title: card.title, cause: codeMessage(card.code) })),
    ...report.truncated.map((card) => ({ id: card.id, title: card.title, cause: t('strip.cut_at').replace('{count}', formatNumber(card.rows)) })),
  ];
}
