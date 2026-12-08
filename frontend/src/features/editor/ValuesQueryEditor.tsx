import { useId } from 'react';

import type { Project } from '../../api/types';
import { Button } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { plural, t, type MessageKey } from '../../i18n';
import { useProjects } from '../admin/adminQueries';
import { formatNumber } from '../dashboards/charts/format';
import { formatRunTime } from '../dashboards/runTime';
import { readValueList } from '../dashboards/valueList';
import { useSchema } from '../explorer/schema';
import type { FilterDraft } from './filterInput';
import { SqlEditor } from './SqlEditor';
import { usePreview, type Preview } from './usePreview';
import { previewBody } from './previewValues';
import { ValuesPreview } from './ValuesPreview';

interface ValuesQueryEditorProps {
  draft: FilterDraft;
  onChange: (draft: FilterDraft) => void;
  /** A failed check before saving. */
  error: MessageKey | undefined;
}

// The card editor's SQL frame is 252px; a values query is short, so 132px (170px on phones), still resizable.
const SHORT_SQL = '[&>div]:h-33 [&>div]:min-h-24 max-phone:[&>div]:h-42.5';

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
      <time dateTime={new Date(shown.at).toISOString()} dir="ltr" className="font-mono text-mono-small">
        {formatRunTime(shown.at)}
      </time>
      {read.ok && `، ${plural('filters.picked', read.list.options.length, formatNumber(read.list.options.length))}`}
      {stale && `، ${t('editor.before_edit')}`}
    </span>
  );
}

/** Under the SQL: the column rule and what a values query cannot use, or the failed check before saving. */
function SqlFoot({ error }: { error: MessageKey | undefined }) {
  if (error !== undefined) {
    return (
      <p role="alert" className="text-label-small text-down">
        {t(error)}
      </p>
    );
  }
  return (
    <p className="text-label-small text-muted">
      {t('filters.values_sql_hint')}{' '}
      <code dir="ltr" className="font-mono text-mono-small">
        {'{{region}}'}
      </code>
      .
    </p>
  );
}

function QueryForm({ draft, onChange, error, projects }: ValuesQueryEditorProps & { projects: readonly Project[] }) {
  const labelId = useId();
  const preview = usePreview();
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
            onChange={(event) => onChange({ ...draft, queryProjectId: event.target.value === '' ? null : Number(event.target.value) })}
            className={inputClass}
          >
            {draft.queryProjectId === null && <option value="">{t('filters.values_project_pick')}</option>}
            {projects.map((project) => (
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
            <Button onClick={run} disabled={preview.pending || blank}>
              <Icon name="play" />
              {preview.pending ? t('filters.values_previewing') : t('filters.values_preview')}
            </Button>
          </div>
        </div>
        <div className={SHORT_SQL}>
          <SqlEditor value={draft.querySql} onChange={(querySql) => onChange({ ...draft, querySql })} labelId={labelId} filterNames={[]} schema={schema.data} onRun={run} />
        </div>
        <SqlFoot error={error} />
      </div>
      <ValuesPreview preview={preview} sql={draft.querySql} label={draft.label.trim() === '' ? draft.name : draft.label.trim()} multiple={draft.multiple} />
    </div>
  );
}

/** The project, the SQL with its run bar, and the preview, for a filter whose values come from a query. */
export function ValuesQueryEditor(props: ValuesQueryEditorProps) {
  const projects = useProjects();
  return (
    <QueryView query={projects} loading={<Skeleton lines={4} />}>
      {/* Keyed by the project, so a preview of one project's data never shows beside another's. */}
      {(list) => <QueryForm key={props.draft.queryProjectId ?? 'none'} {...props} projects={list} />}
    </QueryView>
  );
}
