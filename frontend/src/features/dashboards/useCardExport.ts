import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useState } from 'react';

import type { FilterValues, QueryResult, Widget } from '../../api/types';
import { plural, t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { loadPdf } from '../export/loadPdf';
import { useExportJob, type ExportOutcome, type Job } from '../export/useExportJob';
import { isPrivateCard } from './AnalyticCard';
import { formatNumber } from './charts/format';
import { DrillContext } from './drillContext';
import { csvFileName, exportWidgetCsv, type ExportSummary } from './exportCsv';
import { exportWidgetXlsx } from './exportXlsx';
import { cardXlsxName } from '../export/fileName';

/** How long the "downloaded" line stays before it leaves (docs/design/share.md, "Card tools"). */
const DONE_MS = 4000;

export type CardFormat = 'csv' | 'xlsx' | 'pdf';

/** What the receipt under the card header says. */
export type Receipt =
  | { kind: 'running'; format: CardFormat }
  | { kind: 'done'; name: string }
  | { kind: 'cut'; text: string }
  | { kind: 'failed'; text: string };

/** A file of the card's rows as a finished job: its name, and the cut notice when the server stopped at its row limit. */
function rowsOutcome(widget: Widget, summary: ExportSummary, fileName: string, sheets: number): ExportOutcome {
  const cut = summary.rowCount === null ? t('export.truncated') : plural('export.truncated_rows', summary.rowCount, formatNumber(summary.rowCount));
  return {
    fileName,
    pages: 0,
    sheets,
    cards: 1,
    tabs: 1,
    lost: summary.truncated ? [{ id: widget.id, title: widget.title, cause: `${cut}. ${t('receipt.cut_tail')}` }] : [],
  };
}

function csvOutcome(widget: Widget, filters: FilterValues): Job {
  return async (signal) => rowsOutcome(widget, await exportWidgetCsv(widget, filters, signal), csvFileName(widget.title, widget.id), 0);
}

function xlsxOutcome(widget: Widget, filters: FilterValues): Job {
  return async (signal) => rowsOutcome(widget, await exportWidgetXlsx(widget, filters, signal), cardXlsxName(widget.title, widget.id), 1);
}

/**
 * Downloading one card as CSV, Excel or PDF, and the receipt line that says how it
 * went. One download at a time; a new one replaces the line.
 */
export function useCardExport(widget: Widget, filters: FilterValues, result?: QueryResult) {
  const restricted = isPrivateCard(widget) || result?.period !== undefined;
  const job = useExportJob();
  const client = useQueryClient();
  const me = useMe();
  const dashboardFilters = useContext(DrillContext).filters;
  const [format, setFormat] = useState<CardFormat>('csv');

  const startCsv = useCallback(() => {
    setFormat('csv');
    void job.run(csvOutcome(widget, filters));
  }, [job, widget, filters]);

  const startXlsx = useCallback(() => {
    setFormat('xlsx');
    void job.run(xlsxOutcome(widget, filters));
  }, [job, widget, filters]);

  const startPdf = useCallback(() => {
    setFormat('pdf');
    void job.run(async (signal) => {
      const { exportCardPdf } = await loadPdf();
      return exportCardPdf({ client, widget, applied: filters, filters: dashboardFilters, by: me.data?.name ?? '', signal });
    });
  }, [job, client, widget, filters, dashboardFilters, me.data?.name]);

  const { state, dismiss } = job;
  useEffect(() => {
    if (restricted && state.phase !== 'idle') {
      dismiss();
      return;
    }
    if (state.phase !== 'ready') {
      return undefined;
    }
    const timer = window.setTimeout(dismiss, DONE_MS);
    return () => window.clearTimeout(timer);
  }, [state, dismiss, restricted]);

  if (restricted) return null;
  let receipt: Receipt | null = null;
  if (state.phase === 'running') {
    receipt = { kind: 'running', format };
  } else if (state.phase === 'ready') {
    receipt = { kind: 'done', name: state.outcome.fileName };
  } else if (state.phase === 'partial') {
    receipt = { kind: 'cut', text: state.outcome.lost[0]?.cause ?? '' };
  } else if (state.phase === 'failed') {
    receipt = { kind: 'failed', text: state.cause };
  }
  return { receipt, startCsv, startXlsx, startPdf, cancel: job.cancel, retry: job.retry, close: job.dismiss };
}

