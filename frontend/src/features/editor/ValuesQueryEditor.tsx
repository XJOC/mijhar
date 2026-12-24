import { useId } from 'react';

import type { WorkspaceDatabase } from '../../api/types';
import { Field, inputClass } from '../../components/form';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { plural, t, type MessageKey } from '../../i18n';
import { useMe } from '../auth/useMe';
import { formatNumber } from '../dashboards/charts/format';
import { formatRunTime } from '../dashboards/runTime';
import { useSubjectText } from '../questions/words';
import { readValueList } from '../dashboards/valueList';
import { useSchema } from '../explorer/schema';
import { useCardDatabases } from './cardAccess';
import type { FilterDraft } from './filterInput';
import { RunButton } from './RunButton';
import { SqlEditor } from './SqlEditor';
import type { Preview } from './usePreview';
import { previewBody } from './previewValues';

interface ValuesQueryEditorProps {
  draft: FilterDraft;
  onChange: (draft: FilterDraft) => void;
  /** A failed check before saving. */
  error: MessageKey | undefined;
  preview: Preview;
  /** The preview button is the screen's one primary action right now. */
  previewPrimary: boolean;
}

const PREVIEW_LABELS = { idle: t('filters.values_preview'), pending: t('filters.values_previewing') };

/** When the shown preview arrived and how many values it has; warn once the SQL moved on. */
function RunMeta({ preview, stale }: { preview: Preview; stale: boolean }) {
  const shown = preview.lastGood;
  if (preview.pending || shown === null || preview.result === null) {
    return null;
  }
  const read = readValueList(shown.result);
  return (
    <span className={`text-label ${stale ? 'text-warn' : 'text-muted'}`}>
      {t('filters.values_last')}{' '}
      <time dateTime={new Date(shown.at).toISOString()} dir="ltr" className="font-figure text-figure-small">
        {formatRunTime(shown.at)}
      </time>
      {read.ok && `${t('list.comma')} ${plural('filters.picked', read.list.options.length, formatNumber(read.list.options.length))}`}
      {stale && `${t('list.comma')} ${t('editor.before_edit')}`}
    </span>
  );
}

/** Under the SQL: the column rule and what a values query cannot use, or the failed check before saving. */
function SqlFoot({ error }: { error: MessageKey | undefined }) {
  const words = useSubjectText();
  if (error !== undefined) {
    return (
      <p role="alert" className="text-label-small text-down">
        {t(error)}
      </p>
    );
  }
  return (
    <p className="text-label-small text-muted">
      {words('filters.values_sql_hint')}{' '}
      <code dir="ltr" className="font-mono text-mono-small">
        {'{{region}}'}
      </code>
      .
    </p>
  );
}

function QueryForm({ draft, onChange, error, databases, preview, previewPrimary }: ValuesQueryEditorProps & { databases: readonly WorkspaceDatabase[] }) {
  const labelId = useId();
  const schema = useSchema(draft.queryProjectId ?? 0, draft.queryProjectId !== null);
  const blank = draft.querySql.trim() === '' || draft.queryProjectId === null;
  const stale = preview.ranSql !== null && preview.ranSql !== draft.querySql;

  function run() {
    if (!blank && draft.queryProjectId !== null) {
      preview.run(draft.queryProjectId, previewBody(draft.querySql));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label={t('filters.values_project')} hint={t('filters.values_project_hint')}>
        {(props) => (
          <select
            {...props}
            value={draft.queryProjectId ?? ''}
            onChange={(event) => {
              // A preview of one project's data never shows beside another's.
              preview.reset();
              onChange({ ...draft, queryProjectId: event.target.value === '' ? null : Number(event.target.value) });
            }}
            className={inputClass}
          >
            {draft.queryProjectId === null && <option value="">{t('filters.values_project_pick')}</option>}
            {databases.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <h4 id={labelId} className="text-label font-medium text-ink-2">
            SQL <span className="font-normal text-muted">{t('filters.values_sql')}</span>
          </h4>
          <div className="flex items-center gap-3">
            <RunMeta preview={preview} stale={stale} />
            <RunButton onRun={run} pending={preview.pending} primary={previewPrimary} shortcut disabled={blank} labels={PREVIEW_LABELS} />
          </div>
        </div>
        <SqlEditor compact value={draft.querySql} onChange={(querySql) => onChange({ ...draft, querySql })} labelId={labelId} filterNames={[]} schema={schema.data} onRun={run} />
        <SqlFoot error={error} />
      </div>
    </div>
  );
}

/** The database and the SQL with its run bar, for a filter whose values come from a query. */
export function ValuesQueryEditor(props: ValuesQueryEditorProps) {
  const { query, databases } = useCardDatabases(useMe().data?.role === 'admin');
  return (
    <QueryView query={query} loading={<Skeleton lines={4} />}>
      {() => <QueryForm {...props} databases={databases?.filter((db) => !db.builder_only) ?? []} />}
    </QueryView>
  );
}
