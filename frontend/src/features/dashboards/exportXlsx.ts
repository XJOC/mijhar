import { apiDownload } from '../../api/client';
import type { FilterValues, RunRequest, Widget } from '../../api/types';
import { cardXlsxName } from '../export/fileName';
import { readExportHeaders, saveBlob, type ExportSummary } from './exportCsv';

/**
 * The card's rows as a workbook the server writes. Fetched like the CSV, so the
 * page can read the cut headers; the file itself holds nothing but the data.
 */
export async function exportWidgetXlsx(widget: Widget, filters: FilterValues, signal: AbortSignal): Promise<ExportSummary> {
  const { blob, headers } = await apiDownload(`/widgets/${String(widget.id)}/export.xlsx`, { filters } satisfies RunRequest, signal);
  signal.throwIfAborted();
  saveBlob(blob, cardXlsxName(widget.title, widget.id));
  return readExportHeaders(headers);
}
