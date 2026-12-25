import { useId } from 'react';

import { errorMessage } from '../../api/errors';
import type { DashboardFilter, FilterValues, QueryResult, Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { useSubjectText } from '../questions/words';
import { toPreviewBody } from './previewInput';
import { RunButton } from './RunButton';
import { rowsColumnCheck } from './rowsSource';
import { SqlEditor } from './SqlEditor';
import { usePreview } from './usePreview';

interface RowsSourcePanelProps {
  sql: string;
  onSql: (sql: string) => void;
  projectId: number;
  filters: readonly DashboardFilter[];
  /** The trial values of the settings column, the same ones the card's own preview uses. */
  values: FilterValues;
  schema: Schema | undefined;
  /** The category column a click is by; the rows query's result must hold it. */
  column: string | null;
  /** The second column of a split chart, which the click is by as well. */
  split: string | undefined;
}

/** Under the editor: what the server adds, then whether the last preview holds the column the click needs. */
function Foot({ error, result, column, split }: { error: unknown; result: QueryResult | null; column: string | null; split: string | undefined }) {
  const words = useSubjectText();
  if (error !== null) {
    return (
      <p role="alert" className="text-label text-down">
        {errorMessage(error)}
      </p>
    );
  }
  return (
    <>
      <p className="text-label-small text-muted">
        {column === null ? words('editor.rows_hint_no_column') : fill(t('editor.rows_hint'), { column })}
      </p>
      {[column, split ?? null].map((name) => {
        const check = rowsColumnCheck(result, name);
        return check !== null && name !== null && (
          <p key={name} role="status" className={`text-label ${check ? 'text-up' : 'text-down'}`}>
            {fill(t(check ? 'editor.rows_has_column' : 'editor.rows_missing_column'), { column: name })}
          </p>
        );
      })}
    </>
  );
}

/**
 * The "rows on click" query (PROJECT_PLAN 2.24): the same SQL block as the
 * card's own, with a run that previews it through the editor's own preview
 * route. The server wraps it with the clicked value's condition, so the
 * preview shows the query as written, with the trial filter values.
 */
export function RowsSourcePanel({ sql, onSql, projectId, filters, values, schema, column, split }: RowsSourcePanelProps) {
  const words = useSubjectText();
  const labelId = useId();
  const preview = usePreview();
  const blank = sql.trim() === '';
  const run = () => preview.run(projectId, toPreviewBody(sql, filters, values));
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-6 pt-3 pb-2.5 max-sheet:px-4.5 max-phone:px-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={labelId} className="text-label font-medium text-ink-2">
          {t('editor.rows_label')}
        </h2>
        <div className="flex items-center gap-2">
          {!blank && <Button onClick={() => onSql('')}>{t('editor.rows_clear')}</Button>}
          <RunButton onRun={run} pending={preview.pending} primary={false} disabled={blank} shortcut />
        </div>
      </div>
      <SqlEditor value={sql} onChange={onSql} labelId={labelId} filterNames={filters.map((filter) => filter.name)} schema={schema} onRun={run} />
      <Foot error={preview.error} result={preview.result} column={column} split={split} />
      <p className="text-label-small text-muted">{blank ? words('editor.rows_empty') : t('editor.rows_preview_hint')}</p>
      {preview.result !== null && <DataTable result={preview.result} variant="framed" />}
    </section>
  );
}
