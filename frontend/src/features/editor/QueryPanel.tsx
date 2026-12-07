import { useId } from 'react';

import { errorMessage } from '../../api/errors';
import type { Schema } from '../../api/types';
import { ErrorCode } from '../../components/ErrorState';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { formatRunTime } from '../dashboards/runTime';
import { RunButton } from './RunButton';
import { SqlEditor } from './SqlEditor';
import type { Preview } from './usePreview';

interface QueryPanelProps {
  sql: string;
  onSql: (sql: string) => void;
  filterNames: readonly string[];
  schema: Schema | undefined;
  preview: Preview;
  onRun: () => void;
  runPrimary: boolean;
  sqlNewerThanRun: boolean;
}

/** When the shown result arrived and how many rows it has. */
function RunMeta({ preview, stale }: { preview: Preview; stale: boolean }) {
  if (preview.pending) {
    return <span className="text-label text-muted">{t('editor.running')}</span>;
  }
  const shown = preview.lastGood;
  if (shown === null || preview.result === null) {
    return null;
  }
  const rows = shown.result.rows.length;
  return (
    <span className="text-label text-muted">
      {t('editor.last_run')}{' '}
      <time dateTime={new Date(shown.at).toISOString()} dir="ltr" className="font-mono text-mono-small text-ink-2">
        {formatRunTime(shown.at)}
      </time>
      {'، '}
      {plural('table.rows', rows, formatNumber(rows))}
      {stale && `، ${t('editor.before_edit')}`}
    </span>
  );
}

/** Under the SQL: how filters are written, or why the last run failed. */
function QueryFoot({ error }: { error: unknown }) {
  if (error !== null) {
    // The server names the cause by code only, so no token is underlined (DESIGN.md, Card editor).
    return (
      <p role="alert" className="text-label text-down">
        {errorMessage(error)}
        <ErrorCode error={error} />
      </p>
    );
  }
  return (
    <p className="text-label-small text-muted">
      {t('editor.sql_hint_name')}{' '}
      <code dir="ltr" className="font-mono text-mono-small">
        {'{{city}}'}
      </code>
      {t('editor.sql_hint_block')}{' '}
      <code dir="ltr" className="font-mono text-mono-small">
        [[ ]]
      </code>{' '}
      {t('editor.sql_hint_end')}
    </p>
  );
}

/** The SQL block with its run bar (DESIGN.md, Card editor: SQL editor). */
export function QueryPanel({ sql, onSql, filterNames, schema, preview, onRun, runPrimary, sqlNewerThanRun }: QueryPanelProps) {
  const labelId = useId();
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-6 pt-3 pb-2.5 max-sheet:px-4.5 max-phone:order-4 max-phone:border-b-0 max-phone:px-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={labelId} className="text-label font-medium text-ink-2">
          SQL <span className="font-normal text-muted">{t('editor.sql_label')}</span>
        </h2>
        <div className="flex items-center gap-3">
          <RunMeta preview={preview} stale={sqlNewerThanRun} />
          <RunButton onRun={onRun} pending={preview.pending} primary={runPrimary} shortcut />
        </div>
      </div>
      <SqlEditor value={sql} onChange={onSql} labelId={labelId} filterNames={filterNames} schema={schema} onRun={onRun} />
      <QueryFoot error={preview.error} />
    </section>
  );
}
