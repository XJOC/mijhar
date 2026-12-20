import { useId } from 'react';

import type { WorkspaceDatabase } from '../../api/types';
import { Field, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useSchema } from '../explorer/schema';
import type { FilterDraft } from './filterInput';
import { SqlEditor } from './SqlEditor';

interface LinkedFilterQueryProps {
  draft: FilterDraft;
  databases: readonly WorkspaceDatabase[];
  onChange: (draft: FilterDraft) => void;
}

/** A standalone SQL run cannot verify the relationship or require its parent value. */
export function LinkedFilterQuery({ draft, databases, onChange }: LinkedFilterQueryProps) {
  const label = useId();
  const project = databases.find((db) => db.id === draft.queryProjectId);
  const schema = useSchema(project?.id ?? 0, project !== undefined);
  return (
    <>
      <Field label={t('filters.values_project')} hint={t('filters.values_project_hint')}>
        {(props) => (
          <select
            {...props}
            className={inputClass}
            value={project?.id ?? ''}
            onChange={(event) => onChange({ ...draft, queryProjectId: Number(event.target.value) })}
          >
            {!project && <option value="" disabled>{t('filters.values_project_pick')}</option>}
            {databases.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </Field>
      {project && (
        <div className="flex min-w-0 flex-col gap-2">
          <h4 id={label} className="text-label font-medium text-ink-2">SQL {t('filters.values_sql')}</h4>
          {/* Switching sides must not replay the other filter's SQL as an edit. */}
          <SqlEditor
            key={draft.dependsOn === undefined ? 'parent' : 'child'}
            compact labelId={label} value={draft.querySql} filterNames={[]} schema={schema.data}
            onChange={(querySql) => onChange({ ...draft, querySql })}
            onRun={() => undefined}
          />
        </div>
      )}
    </>
  );
}
