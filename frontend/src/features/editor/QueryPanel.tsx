import { useId, useState } from 'react';

import { errorMessage } from '../../api/errors';
import type { Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { plural, t, type MessageKey } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { formatRunTime } from '../dashboards/runTime';
import { RunButton } from './RunButton';
import { SqlEditor } from './SqlEditor';
import type { Preview } from './usePreview';

interface QueryPanelProps {
  sql: string;
  startOpen?: boolean;
  onSql: (sql: string) => void;
  filterNames: readonly string[];
  schema: Schema | undefined;
  preview: Preview;
  onRun: () => void;
  runPrimary: boolean;
  sqlNewerThanRun: boolean;
  /** A builder card that was detached and not yet saved can go back to its question. */
  onReattach?: () => void;
}

/** When the shown result arrived and how many rows it has. */
export function RunMeta({ preview, stale, label = 'editor.last_run', capped = false }: { preview: Preview; stale: boolean; label?: MessageKey; capped?: boolean }) {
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
      {t(label)}{' '}
      <time dateTime={new Date(shown.at).toISOString()} dir="ltr" className="font-mono text-mono-small text-ink-2">
        {formatRunTime(shown.at)}
      </time>
      {t('list.comma')}{' '}
      {capped ? t('builder.first_rows') : plural('table.rows', rows, formatNumber(rows))}
      {stale && `${t('list.comma')} ${t('editor.before_edit')}`}
    </span>
  );
}

/** Under the SQL: how filters are written, or why the last run failed. */
function QueryFoot({ error, onReattach }: { error: unknown; onReattach?: () => void }) {
  if (error !== null) {
    // The server names the cause by code only, so no token is underlined (DESIGN.md, Card editor).
    return <p role="alert" className="text-label text-down">{errorMessage(error)}</p>;
  }
  return (
    <p className="flex flex-wrap justify-between gap-x-4 text-label-small text-muted">
      <span>
      {t('editor.sql_hint_name')}{' '}
      <code dir="ltr" className="font-mono text-mono-small">
        {'{{city}}'}
      </code>
      {t('editor.sql_hint_block')}{' '}
      <code dir="ltr" className="font-mono text-mono-small">
        [[ ]]
      </code>{' '}
      {t('editor.sql_hint_end')}
      </span>
      {onReattach !== undefined && (
        <button type="button" onClick={onReattach} className="text-accent-text underline underline-offset-3">
          {t('builder.reattach')}
        </button>
      )}
    </p>
  );
}

/**
 * On phones the query starts folded unless the person asked to write SQL.
 * The run button sits beside the size line.
 */
export function PhoneToggle({ open, onToggle, lines, controls }: { open: boolean; onToggle: () => void; lines: number; controls: string }) {
  return (
    <span className="hidden max-phone:block">
      <Button aria-expanded={open} aria-controls={controls} onClick={onToggle}>
        {open ? t('editor.hide_query') : t('editor.show_query')}{' '}
        <span className="text-label font-normal text-muted">{plural('editor.lines', lines, formatNumber(lines))}</span>
      </Button>
    </span>
  );
}

/** The SQL block with its run bar (DESIGN.md, Card editor: SQL editor). */
export function QueryPanel({ sql, startOpen = false, onSql, filterNames, schema, preview, onRun, runPrimary, sqlNewerThanRun, onReattach }: QueryPanelProps) {
  const labelId = useId();
  const bodyId = useId();
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-6 pt-3 pb-2.5 max-sheet:px-4.5 max-phone:order-4 max-phone:border-b-0 max-phone:px-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={labelId} className="text-label font-medium text-ink-2">
          SQL <span className="font-normal text-muted">{t('editor.sql_label')}</span>
        </h2>
        <PhoneToggle open={open} onToggle={() => setOpen(!open)} lines={sql.split('\n').length} controls={bodyId} />
        <div className="flex items-center gap-3 max-phone:hidden">
          <RunMeta preview={preview} stale={sqlNewerThanRun} />
          <RunButton onRun={onRun} pending={preview.pending} primary={runPrimary} shortcut />
        </div>
      </div>
      <div id={bodyId} className={`flex flex-col gap-2 ${open ? '' : 'max-phone:hidden'}`}>
        <SqlEditor value={sql} onChange={onSql} labelId={labelId} filterNames={filterNames} schema={schema} onRun={onRun} />
        <QueryFoot error={preview.error} {...(onReattach === undefined ? {} : { onReattach })} />
      </div>
    </section>
  );
}
