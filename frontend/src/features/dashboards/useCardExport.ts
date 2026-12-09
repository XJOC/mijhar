import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useState } from 'react';

import type { FilterValues, Widget } from '../../api/types';
import { plural, t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { loadPdf } from '../export/loadPdf';
import { useExportJob, type ExportOutcome, type Job } from '../export/useExportJob';
import { formatNumber } from './charts/format';
import { DrillContext } from './drillContext';
import { csvFileName, exportWidgetCsv } from './exportCsv';

/** How long the "downloaded" line stays before it leaves (docs/design/share.md, "Card tools"). */
const DONE_MS = 4000;

export type CardFormat = 'csv' | 'pdf';

/** What the receipt under the card header says. */
export type Receipt =
  | { kind: 'running'; format: CardFormat }
  | { kind: 'done'; name: string }
  | { kind: 'cut'; text: string }
  | { kind: 'failed'; text: string };

/** The CSV as a finished job: the file name, and the cut notice when the server stopped at its row limit. */
function csvOutcome(widget: Widget, filters: FilterValues): Job {
  return async () => {
    const summary = await exportWidgetCsv(widget, filters);
    const cut = summary.rowCount === null ? t('export.truncated') : plural('export.truncated_rows', summary.rowCount, formatNumber(summary.rowCount));
    const outcome: ExportOutcome = {
      fileName: csvFileName(widget.title, widget.id),
      pages: 0,
      cards: 1,
      tabs: 1,
      lost: summary.truncated ? [{ id: widget.id, title: widget.title, cause: `${cut}. ${t('receipt.cut_tail')}` }] : [],
    };
    return outcome;
  };
}

/**
 * Downloading one card as CSV or PDF, and the receipt line that says how it
 * went. One download at a time; a new one replaces the line.
 */
export function useCardExport(widget: Widget, filters: FilterValues) {
  const job = useExportJob();
  const client = useQueryClient();
  const me = useMe();
  const dashboardFilters = useContext(DrillContext).filters;
  const [format, setFormat] = useState<CardFormat>('csv');

  const startCsv = useCallback(() => {
    setFormat('csv');
    void job.run(csvOutcome(widget, filters));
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
    if (state.phase !== 'ready') {
      return undefined;
    }
    const timer = window.setTimeout(dismiss, DONE_MS);
    return () => window.clearTimeout(timer);
  }, [state, dismiss]);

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
  return { receipt, startCsv, startPdf, cancel: job.cancel, retry: job.retry, close: job.dismiss };
}

