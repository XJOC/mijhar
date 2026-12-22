import { useEffect } from 'react';

import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import type { ExportSummary } from '../dashboards/exportCsv';
import type { ExportOutcome, useExportJob } from './useExportJob';

/** How long the "downloaded" line stays before it leaves (docs/design/share.md, "Card tools"). */
const DONE_MS = 4000;

/** The formats one result can be downloaded as. */
export type FileFormat = 'csv' | 'xlsx' | 'pdf' | 'json';

/** What the line about a download says. */
export type Receipt =
  | { kind: 'running'; format: FileFormat }
  | { kind: 'done'; name: string }
  | { kind: 'cut'; text: string }
  | { kind: 'failed'; text: string };

/** A file of one result's rows as a finished job: its name, and the cut notice when the server stopped at its row limit. */
export function rowsOutcome(of: { id: number; title: string }, summary: ExportSummary, fileName: string, sheets: number): ExportOutcome {
  const cut = summary.rowCount === null ? t('export.truncated') : plural('export.truncated_rows', summary.rowCount, formatNumber(summary.rowCount));
  return {
    fileName,
    pages: 0,
    sheets,
    cards: 1,
    tabs: 1,
    lost: summary.truncated ? [{ id: of.id, title: of.title, cause: `${cut}. ${t('receipt.cut_tail')}` }] : [],
  };
}

/** The line for the job of a file in `format`; a finished one leaves by itself. */
export function useReceipt({ state, dismiss }: Pick<ReturnType<typeof useExportJob>, 'state' | 'dismiss'>, format: FileFormat): Receipt | null {
  useEffect(() => {
    if (state.phase !== 'ready') {
      return undefined;
    }
    const timer = window.setTimeout(dismiss, DONE_MS);
    return () => window.clearTimeout(timer);
  }, [state, dismiss]);

  switch (state.phase) {
    case 'idle':
      return null;
    case 'running':
      return { kind: 'running', format };
    case 'ready':
      return { kind: 'done', name: state.outcome.fileName };
    case 'partial':
      return { kind: 'cut', text: state.outcome.lost[0]?.cause ?? '' };
    case 'failed':
      return { kind: 'failed', text: state.cause };
  }
}
