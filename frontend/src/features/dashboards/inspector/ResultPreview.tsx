import type { QueryResult } from '../../../api/types';
import { CellText, columnAlign, numericColumns } from '../../../components/DataTable';
import { plural, t } from '../../../i18n';
import { formatNumber, isIdColumn } from '../charts/format';

// Enough rows to see the result's shape without scrolling the inspector.
const PREVIEW_ROWS = 5;

/** The first rows in mono, left to right, with numbers formatted as on the board. */
export function ResultPreview({ result }: { result: QueryResult }) {
  const shown = result.rows.slice(0, PREVIEW_ROWS);
  const align = numericColumns(result).map((numeric) => columnAlign(numeric).text);
  return (
    <section>
      <h3 className="mb-1.5 text-label font-medium text-muted">{t('inspector.preview')}</h3>
      <div dir="ltr" className="overflow-x-auto rounded-md border border-seam">
        <table className="w-full border-separate border-spacing-0 font-mono text-figure">
          <thead>
            <tr>
              {result.columns.map((column, index) => (
                <th key={index} className={`bg-panel-2 px-2.5 py-1.5 text-mono-small font-medium whitespace-nowrap text-muted ${align[index] ?? ''}`}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {result.columns.map((column, index) => (
                  <td key={index} className={`border-t border-grid px-2.5 py-1.25 whitespace-nowrap text-ink-2 ${align[index] ?? ''}`}>
                    <CellText cell={row[index] ?? null} raw={isIdColumn(column)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.rows.length > shown.length && (
        <p className="mt-1.5 text-label text-muted">
          {plural('inspector.showing', result.rows.length, formatNumber(result.rows.length)).replace(
            '{shown}',
            formatNumber(shown.length),
          )}
        </p>
      )}
    </section>
  );
}
