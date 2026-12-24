import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useState } from 'react';

import type { FilterValues, QueryResult, Widget } from '../../api/types';
import { useMe } from '../auth/useMe';
import { loadPdf } from '../export/loadPdf';
import { rowsOutcome, useReceipt, type FileFormat } from '../export/receipt';
import { useExportJob, type Job } from '../export/useExportJob';
import { isPrivateCard } from './AnalyticCard';
import { DrillContext } from './drillContext';
import { csvFileName, exportWidgetCsv } from './exportCsv';
import { exportWidgetXlsx } from './exportXlsx';
import { cardXlsxName } from '../export/fileName';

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
  const [format, setFormat] = useState<FileFormat>('csv');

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

  const receipt = useReceipt(job, format);
  const { state, dismiss } = job;
  // A card can become private while its file is still on the way.
  useEffect(() => {
    if (restricted && state.phase !== 'idle') dismiss();
  }, [state, dismiss, restricted]);
  if (restricted) return null;
  return { receipt, startCsv, startXlsx, startPdf, cancel: job.cancel, retry: job.retry, close: job.dismiss };
}

