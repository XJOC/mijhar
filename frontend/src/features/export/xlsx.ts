import { apiDownload } from '../../api/client';
import type { DashboardExportRequest, DashboardView, FilterValues } from '../../api/types';
import { saveBlob } from '../dashboards/exportCsv';
import { countScope, exportScope } from './scope';
import { dashboardXlsxName } from './fileName';
import { lostFromReport, readExportReport } from './xlsxReport';
import type { ExportOutcome } from './useExportJob';

interface Request {
  dashboard: Pick<DashboardView, 'id' | 'title' | 'tabs' | 'widgets'>;
  /** The applied filters: the file holds what the board shows. */
  applied: FilterValues;
  /** The tab to cover, or null for every tab. */
  openTabId: number | null;
  signal: AbortSignal;
}

/**
 * The dashboard's query cards as one workbook the server prepares: it runs the
 * cards one after the other and answers once, so there is no progress to show.
 * A card that failed or was cut is in the report header, and the file still ships.
 */
export async function exportDashboardXlsx({ dashboard, applied, openTabId, signal }: Request): Promise<ExportOutcome> {
  const body: DashboardExportRequest = { filters: applied, tab_id: openTabId };
  const { blob, headers } = await apiDownload(`/dashboards/${String(dashboard.id)}/export.xlsx`, body, signal);
  signal.throwIfAborted();
  const fileName = dashboardXlsxName(dashboard.title, dashboard.id);
  saveBlob(blob, fileName);
  const report = readExportReport(headers);
  const { queries, tabs } = countScope(exportScope(dashboard, openTabId));
  return { fileName, pages: 0, sheets: report?.sheets ?? queries + 1, cards: queries, tabs, lost: lostFromReport(report) };
}
