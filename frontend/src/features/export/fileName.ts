import { exportFileName } from '../dashboards/exportCsv';

/** A dashboard's PDF: its title, and the tab's name when the export covers one tab only. */
export function dashboardPdfName(title: string, tabName: string | null, dashboardId: number): string {
  return exportFileName(tabName === null ? title : `${title} - ${tabName}`, `dashboard-${String(dashboardId)}`, 'pdf');
}

/** A card's PDF is named as its CSV is: by its title. */
export function cardPdfName(title: string, widgetId: number): string {
  return exportFileName(title, `widget-${String(widgetId)}`, 'pdf');
}
