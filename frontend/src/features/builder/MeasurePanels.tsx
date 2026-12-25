import { useState } from 'react';

import type { BuilderMeasure, ColumnMeasure, ColumnRef } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv, type BuilderEnv } from './BuilderContext';
import { keysLast, pickGroups } from './columnPicker';
import { defaultMeasureName, followsChoice } from './defaultNames';
import { takenResultNames } from './defOps';
import { textProblem } from './fieldProblems';
import { fnWord, MEASURE_FNS, type MeasureFn } from './fnWords';
import { refWords } from './labels';
import { Field, FieldError, MONO_INPUT, OptionRow, SELECT_CLASS } from './Options';
import { countWords } from './outputNames';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { sameRef } from './refs';
import { STEP_TITLE } from './Step';
import { UsedMark } from './ui';

interface MeasureFnProps {
  anchor: HTMLElement | null;
  onPick: (fn: MeasureFn) => void;
  onClose: () => void;
}

/** "احسب": what can be worked out. All but a count go on to the column they are worked out of. */
export function MeasureFnPanel({ anchor, onPick, onClose }: MeasureFnProps) {
  const { def, schema, labels } = useBuilderEnv();
  // A sum with no number to add up would lead to an empty list.
  const fns = MEASURE_FNS.filter((fn) => fn === 'count' || pickGroups(def, schema, 'measure', fn).length > 0);
  return (
    <Panel title={t(STEP_TITLE.measure)} anchor={anchor} onClose={onClose}>
      <PanelBody>
        <div>
          {fns.map((fn) => (
            <OptionRow key={fn} onPick={() => onPick(fn)}>
              <span className="min-w-0 flex-1">{fn === 'count' ? countWords(def, { labels, schema }) : `${fnWord(fn)}…`}</span>
              {fn === 'count' && def.measures.some((measure) => measure.fn === 'count') && <UsedMark />}
            </OptionRow>
          ))}
        </div>
      </PanelBody>
    </Panel>
  );
}

interface MeasurePanelProps {
  anchor: HTMLElement | null;
  index: number;
  initial: BuilderMeasure;
  onSave: (measure: BuilderMeasure) => void;
  onRemove: () => void;
  onClose: () => void;
}

function columnOptions({ def, schema }: BuilderEnv, fn: ColumnMeasure['fn']): ColumnRef[] {
  const groups = pickGroups(def, schema, 'measure', fn).filter((group) => group.role !== 'related');
  return keysLast(groups.flatMap((group) => group.columns), schema).map((column) => column.ref);
}

/** The column a changed function reads: the same one while it can, else the first it can. */
export function keptColumn(options: readonly ColumnRef[], current: ColumnRef | undefined): ColumnRef | undefined {
  return options.find((ref) => current !== undefined && sameRef(ref, current)) ?? options[0] ?? current;
}

function MeasureColumn({ options, current, onPick }: { options: ColumnRef[]; current: ColumnRef; onPick: (ref: ColumnRef) => void }) {
  const { def, labels } = useBuilderEnv();
  return (
    <Field label={t('builder.measure_column')}>
      {(id) => (
        <select
          id={id}
          value={options.findIndex((ref) => sameRef(ref, current))}
          onChange={(event) => {
            const picked = options[Number(event.target.value)];
            if (picked !== undefined) {
              onPick(picked);
            }
          }}
          className={SELECT_CLASS}
        >
          {options.map((ref, position) => (
            <option key={position} value={position}>
              {refWords(ref, def, labels)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** The editor of a measure: the function, the column, and "الاسم في النتيجة". */
export function MeasurePanel({ anchor, index, initial, onSave, onRemove, onClose }: MeasurePanelProps) {
  const env = useBuilderEnv();
  const taken = takenResultNames(env.def, { measure: index });
  const [measure, setMeasure] = useState<BuilderMeasure>(initial);
  const [named, setNamed] = useState(!followsChoice(initial.as, defaultMeasureName(initial, taken), env.kept));
  const options = measure.fn === 'count' ? [] : columnOptions(env, measure.fn);
  const nameProblem = taken.includes(measure.as) ? 'builder.err.duplicate' : textProblem('name', measure.as);
  const ready = nameProblem === null && (measure.fn === 'count' || options.some((ref) => sameRef(ref, measure.column)));
  const changeFn = (fn: MeasureFn) => {
    const column = fn === 'count' ? undefined : keptColumn(columnOptions(env, fn), 'column' in measure ? measure.column : undefined);
    const next: BuilderMeasure = fn === 'count' || column === undefined ? { fn: 'count', as: measure.as } : { fn, column, as: measure.as };
    setMeasure(named ? next : { ...next, as: defaultMeasureName(next, taken) });
  };
  const changeColumn = (column: ColumnRef) => {
    if (measure.fn === 'count') {
      return;
    }
    const next: BuilderMeasure = { fn: measure.fn, column, as: measure.as };
    setMeasure(named ? next : { ...next, as: defaultMeasureName(next, taken) });
  };
  const done = () => ready && onSave(measure);
  return (
    <Panel title={t('builder.measure_title')} anchor={anchor} onClose={onClose} onDone={done}>
      <PanelBody>
        <Field label={t('builder.measure_fn')}>
          {(id) => (
            <select id={id} value={measure.fn} onChange={(event) => changeFn(event.target.value as MeasureFn)} className={SELECT_CLASS}>
              {MEASURE_FNS.map((fn) => (
                <option key={fn} value={fn}>
                  {fnWord(fn)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {measure.fn !== 'count' && <MeasureColumn options={options} current={measure.column} onPick={changeColumn} />}
        <Field label={t('builder.result_name')} hint={t('builder.result_name_hint')}>
          {(id) => (
            <input
              id={id}
              value={measure.as}
              onChange={(event) => {
                setNamed(true);
                setMeasure({ ...measure, as: event.target.value });
              }}
              spellCheck={false}
              aria-invalid={nameProblem !== null}
              className={MONO_INPUT}
            />
          )}
        </Field>
        {nameProblem !== null && <FieldError>{t(nameProblem)}</FieldError>}
      </PanelBody>
      <PanelFooter onRemove={onRemove} onDone={done} doneDisabled={!ready} />
    </Panel>
  );
}
