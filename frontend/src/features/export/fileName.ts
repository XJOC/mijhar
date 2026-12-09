import { exportFileName } from '../dashboards/exportCsv';

/** A dashboard's PDF: its title, and the tab's name when the export covers one tab only. */
export function dashboardPdfName(title: string, tabName: string | null, dashboardId: number): string {
  return exportFileName(tabName === null ? title : `${title} - ${tabName}`, `dashboard-${String(dashboardId)}`, 'pdf');
}

/** A card's PDF is named as its CSV is: by its title. */
export function cardPdfName(title: string, widgetId: number): string {
  return exportFileName(title, `widget-${String(widgetId)}`, 'pdf');
}

/** A dashboard's workbook is named by its title alone; every tab or one, it is the board's file. */
export function dashboardXlsxName(title: string, dashboardId: number): string {
  return exportFileName(title, `dashboard-${String(dashboardId)}`, 'xlsx');
}

/** A card's workbook is named as its CSV is: by its title. */
export function cardXlsxName(title: string, widgetId: number): string {
  return exportFileName(title, `widget-${String(widgetId)}`, 'xlsx');
}
