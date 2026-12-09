import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useMe } from '../auth/useMe';
import { loadPdf } from './loadPdf';
import { useExportJob, type ExportFormat } from './useExportJob';
import { exportDashboardXlsx } from './xlsx';

type Source = Pick<DashboardView, 'id' | 'title' | 'filters' | 'tabs' | 'widgets'>;

/**
 * Starts a dashboard export and keeps its state for the strip. The cards run
 * through the board's own queries, with the filters that are applied now.
 */
export function useDashboardExport(dashboard: Source, applied: FilterValues, openTab: Tab | null) {
  const job = useExportJob();
  const client = useQueryClient();
  const me = useMe();
  const layout = useBoardLayout();
  // The tab the running or last export covers, so the strip names it.
  const [covered, setCovered] = useState<Tab | null>(null);
  // What the running or last export makes, so the strip words it.
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const { run } = job;
  const by = me.data?.name ?? '';

  const start = useCallback(
    (chosen: ExportFormat, openTabId: number | null) => {
      setCovered(openTabId === null ? null : openTab);
      setFormat(chosen);
      if (chosen === 'xlsx') {
        void run((signal) => exportDashboardXlsx({ dashboard, applied, openTabId, signal }));
        return;
      }
      void run(async (signal, onProgress) => {
        const { exportDashboardPdf } = await loadPdf();
        return exportDashboardPdf({ client, dashboard, layout, applied, openTabId, by, signal, onProgress });
      });
    },
    [run, client, dashboard, layout, applied, openTab, by],
  );

  return { ...job, start, covered, format };
}
