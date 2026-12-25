import { useState } from 'react';

import type { BuilderCondition, ConditionOp } from '../../api/builder';
import { t } from '../../i18n';
import { autoPreview } from './autoPreview';
import { useBuilderEnv } from './BuilderContext';
import { columnInfo } from './columnInfo';
import { isFilterOp, isListOp, listValues, OPS_BY_KIND, withOp, withTyped } from './conditionModel';
import { saveCondition } from './defOps';
import { useSubjectText } from '../questions/words';
import { FilterSource, filtersFor } from './FilterSource';
import { FullSegmented, SELECT_CLASS } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { RefName } from './ui';
import { suggestionKey, valuesOf, type ValueSuggestions } from './useValueSuggestions';
import { valueSuggestionQuestion } from './previewSql';
import { runStage } from './stageQuery';
import { validateBuilderDef } from './validate';
import { BetweenFields, ChipsField, LastFields, OneValueField, type ValueType } from './ValueEditors';
import { ValuePick } from './ValuePick';

interface ConditionPanelProps {
  anchor: HTMLElement | null;
  /** null for a new condition. */
  index: number | null;
  initial: BuilderCondition;
  suggestions: ValueSuggestions;
  onSave: (condition: BuilderCondition) => void;
  onRemove?: () => void;
  onBack?: () => void;
  onClose: () => void;
}

const SINGLE: Partial<Record<ConditionOp, ValueType>> = {
  contains: 'like',
  starts_with: 'like',
  gt: 'number',
  gte: 'number',
  lt: 'number',
  lte: 'number',
  on: 'date',
  before: 'date',
  after: 'date',
};

/** The operation as it reads over its values; a pill has shorter words, between the column and the values. */
function opLabel(op: ConditionOp, kind: string): string {
  if (op === 'is' || op === 'is_not') return t(op === 'is' ? 'desk.op_is' : 'desk.op_is_not');
  return op === 'between' && kind === 'date' ? t('builder.op.between_dates') : t(`builder.op.${op}`);
}

interface ValuesProps {
  draft: BuilderCondition;
  kind: string;
  onChange: (next: BuilderCondition) => void;
  onTyped: (value: string) => void;
  suggestions: ValueSuggestions;
  projectId: number;
}

/** A derived table only exists inside its query, so a standalone value lookup cannot read it. */
function useStageValues(column: BuilderCondition['column'], physical: ValueSuggestions): ValueSuggestions {
  const env = useBuilderEnv();
  const [found, setFound] = useState<string[]>();
  const [status, setStatus] = useState<ValueSuggestions['status']>(null);
  const source = env.def.source;
  if (!source || !('table' in column) || column.table !== env.def.table) return physical;
  return {
    cached: () => found,
    status,
    load: (field) => {
      const key = suggestionKey(env.projectId, field);
      setStatus({ key, state: 'loading' });
      runStage(env, { ...valueSuggestionQuestion(field), source }).then((result) => {
        setFound(valuesOf(result));
        setStatus(null);
      }).catch(() => setStatus({ key, state: 'failed' }));
    },
  };
}

/** The fields the chosen operation needs. */
function ValueArea({ draft, kind, onChange, onTyped, suggestions, projectId }: ValuesProps) {
  const env = useBuilderEnv();
  const options = useStageValues(draft.column, suggestions);
  const values = 'values' in draft ? draft.values : [];
  const setValues = (next: string[]) => onChange({ ...draft, values: next } as BuilderCondition);
  const single = SINGLE[draft.op];
  if (draft.op === 'is' || draft.op === 'is_not') {
    return <ValuePick projectId={projectId} column={draft.column} suggestions={options} auto={autoPreview(env.def, env.schema).auto} chosen={values} onChange={setValues} onTyped={onTyped} />;
  }
  if (draft.op === 'eq' || draft.op === 'ne') {
    return <ChipsField label={t('builder.values_label')} type="number" values={values} onChange={setValues} onTyped={onTyped} />;
  }
  if (single !== undefined) {
    const label = single === 'date' ? t('builder.date_label') : t('builder.value_label');
    return <OneValueField label={label} type={single} value={values[0] ?? ''} onChange={(value) => setValues([value])} />;
  }
  if (draft.op === 'between') {
    return <BetweenFields type={kind === 'date' ? 'date' : 'number'} values={values} onChange={setValues} />;
  }
  if (draft.op === 'last') {
    return <LastFields condition={draft} onChange={onChange} />;
  }
  return null;
}

/** What the editor holds. A value counts from the moment it stands in its field: nobody has to know that Enter adds it. */
function useDraft(initial: BuilderCondition) {
  const [draft, setDraft] = useState(initial);
  const [typed, setTyped] = useState('');
  const full = withTyped(draft, typed);
  const turn = (op: ConditionOp) => {
    // Between "is" and "is not" the field stays, with what stands in it.
    if (isListOp(op) && isListOp(draft.op)) return setDraft(withOp(draft, op));
    setDraft(withOp(full, op));
    setTyped('');
  };
  return { draft, setDraft, setTyped, full, turn };
}

/** The editor of one condition (docs/design/builder.md, Conditions by column type). */
export function ConditionPanel({ anchor, index, initial, suggestions, onSave, onRemove, onBack, onClose }: ConditionPanelProps) {
  const env = useBuilderEnv();
  const words = useSubjectText();
  const { draft, setDraft, setTyped, full, turn } = useDraft(initial);
  const info = columnInfo(env.def, env.schema, draft.column);
  const kind = info?.kind ?? 'other';
  const filters = filtersFor(kind, env.filters);
  const fromFilter = isFilterOp(draft.op);
  const at = index ?? env.def.conditions.length;
  const issues = validateBuilderDef(saveCondition(env.def, index, full)).filter((issue) => issue.path.startsWith(`conditions[${String(at)}]`));
  const ready = issues.length === 0;
  const done = () => ready && onSave(full.op === 'is' || full.op === 'is_not' ? { ...full, values: listValues(full) } : full);
  const ops = OPS_BY_KIND[kind];
  return (
    <Panel
      title={
        <>
          {t('builder.condition_on')} <RefName column={draft.column} />
        </>
      }
      anchor={anchor}
      onClose={onClose}
      onDone={done}
      {...(onBack === undefined ? {} : { onBack })}
    >
      <PanelBody>
        {/* With no filter to read there is one source, and nothing to choose. */}
        {(filters.length > 0 || fromFilter) && (
          <FullSegmented
            label={t('builder.value_source')}
            value={fromFilter ? 'filter' : 'fixed'}
            options={[
              { value: 'fixed', label: t('builder.source_fixed') },
              { value: 'filter', label: words('builder.source_filter') },
            ]}
            onChange={(source) => turn(source === 'filter' ? (kind === 'date' ? 'filter_range' : 'filter') : (ops[0] ?? 'null'))}
          />
        )}
        {fromFilter ? (
          <FilterSource kind={kind} filters={env.filters} condition={draft} onChange={setDraft} />
        ) : (
          <>
            <div className="px-3 py-1">
              <select aria-label={t('builder.condition_op')} value={draft.op} onChange={(event) => turn(event.target.value as ConditionOp)} className={SELECT_CLASS}>
                {ops.map((op) => (
                  <option key={op} value={op}>
                    {opLabel(op, kind)}
                  </option>
                ))}
              </select>
            </div>
            <ValueArea draft={draft} kind={kind} onChange={setDraft} onTyped={setTyped} suggestions={suggestions} projectId={env.projectId} />
          </>
        )}
      </PanelBody>
      <PanelFooter {...(onRemove === undefined ? {} : { onRemove })} onDone={done} doneDisabled={!ready} />
    </Panel>
  );
}
