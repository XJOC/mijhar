import { useId, useState, type ReactNode } from 'react';

import { errorMessage } from '../../api/errors';
import type { Schema } from '../../api/types';
import { plural, t } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';
import { formatNumber } from '../dashboards/charts/format';
import { formatRunTime } from '../dashboards/runTime';
import { SqlEditor } from './SqlEditor';
import type { Preview } from './usePreview';

/** When the shown result arrived, how many rows it has, and that the question has moved on since. */
export function RunMeta({ preview, stale }: { preview: Preview; stale: boolean }) {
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
      <time dateTime={new Date(shown.at).toISOString()} dir="ltr" className="font-figure text-figure-small text-ink-2">
        {formatRunTime(shown.at)}
      </time>
      {t('list.comma')} {plural('table.rows', rows, formatNumber(rows))}
      {stale && `${t('list.comma')} ${t('editor.before_edit')}`}
    </span>
  );
}

const CODE = 'font-mono text-mono-small text-ink-2';

/** Under the SQL: what it may be and how filters are written in it, or why the last run failed. */
function QueryFoot({ error, labelId }: { error: unknown; labelId: string }) {
  return (
    <>
      {/* The server names the cause by code only, so no token is underlined (DESIGN.md, Card editor). */}
      {error !== null && <p role="alert" className="text-control text-down">{errorMessage(error)}</p>}
      <p className={error === null ? 'flex flex-wrap gap-x-4 text-label text-muted text-pretty' : 'sr-only'}>
        <span id={labelId} className="font-medium text-ink-2">SQL: {t('editor.sql_label')}</span>
        <span>
          {t('editor.sql_hint_name')} <code dir="ltr" className={CODE}>{'{{city}}'}</code>
          {t('editor.sql_hint_block')} <code dir="ltr" className={CODE}>[[ ]]</code> {t('editor.sql_hint_end')}
        </span>
      </p>
    </>
  );
}

interface QueryPanelProps {
  sql: string;
  /** Open at once on phones too, for whoever asked to write SQL. */
  startOpen?: boolean;
  onSql: (sql: string) => void;
  filterNames: readonly string[];
  schema: Schema | undefined;
  /** On phones, the way to the tables' names while the SQL is open. */
  tables?: ReactNode;
  /** Why the last run failed, where the answer has no room to say it. */
  error: unknown;
  onRun: () => void;
  /** A builder card that was detached and not yet saved can go back to its question. */
  onReattach?: () => void;
}

/** The SQL itself (DESIGN.md, Card editor: SQL editor). On phones it starts folded, so the answer is in sight. */
export function QueryPanel({ sql, startOpen = false, onSql, filterNames, schema, tables, error, onRun, onReattach }: QueryPanelProps) {
  const labelId = useId();
  const bodyId = useId();
  const [open, setOpen] = useState(startOpen);
  const lines = sql.split('\n').length;
  return (
    <div className="flex flex-col gap-2 px-6 pb-2 max-phone:px-3.5">
      <div className="-mx-2.75 flex flex-wrap items-center gap-0.5 phone:hidden">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)} className={LINE_ACTION}>
          {open ? t('editor.hide_query') : t('editor.show_query')}{' '}
          {sql.trim() !== '' && <span className="text-label font-normal text-muted">{plural('editor.lines', lines, formatNumber(lines))}</span>}
        </button>
        {open && tables}
      </div>
      <div id={bodyId} className={`flex flex-col gap-2 ${open ? '' : 'max-phone:hidden'}`}>
        <SqlEditor value={sql} onChange={onSql} labelId={labelId} filterNames={filterNames} schema={schema} onRun={onRun} />
        <QueryFoot error={error} labelId={labelId} />
      </div>
      {onReattach !== undefined && (
        <button type="button" onClick={onReattach} className={`${LINE_ACTION} -mx-2.75 self-start`}>{t('builder.reattach')}</button>
      )}
    </div>
  );
}
