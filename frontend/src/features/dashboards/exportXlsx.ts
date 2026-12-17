import { apiDownload } from '../../api/client';
import type { FilterValues, RunRequest, Widget } from '../../api/types';
import { cardXlsxName } from '../export/fileName';
import { downloadFile, readExportHeaders, type ExportSummary } from './exportCsv';

/**
 * The card's rows as a workbook the server writes. Fetched like the CSV, so the
 * page can read the cut headers; the file itself holds nothing but the data.
 */
export async function exportWidgetXlsx(widget: Widget, filters: FilterValues, signal: AbortSignal): Promise<ExportSummary> {
  const headers = await downloadFile(
    cardXlsxName(widget.title, widget.id),
    (active) => apiDownload(`/widgets/${String(widget.id)}/export.xlsx`, { filters } satisfies RunRequest, active),
    signal,
  );
  return readExportHeaders(headers);
}
