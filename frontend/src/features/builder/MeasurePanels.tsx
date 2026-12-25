import { useState } from 'react';

import type { BuilderMeasure, ColumnMeasure, ColumnRef } from '../../api/builder';
import { t, type MessageKey } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { pickGroups } from './columnPicker';
import { defaultMeasureName } from './defaultNames';
import { takenResultNames } from './defOps';
import { textProblem } from './fieldProblems';
import { Field, FieldError, MONO_INPUT, OptionRow, SELECT_CLASS } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { BuilderIcon } from './builderIcons';
import { isComputedRef, sameRef } from './refs';

export type MeasureFn = BuilderMeasure['fn'];

export const MEASURE_FNS: MeasureFn[] = ['count', 'distinct', 'sum', 'avg', 'min', 'max', 'stddev'];

const FN_WORD: Record<MeasureFn, MessageKey> = {
  count: 'builder.fn.count',
  distinct: 'builder.fn.distinct',
  sum: 'builder.fn.sum',
  avg: 'builder.fn.avg',
  stddev: 'builder.fn.stddev',
  min: 'builder.fn.min',
  max: 'builder.fn.max',
};

export function fnWord(fn: MeasureFn): string {
  return t(FN_WORD[fn]);
}

/** "احسب": the aggregate functions. A count needs no column, so it goes straight to its editor. */
export function MeasureFnPanel({ anchor, onPick, onClose }: { anchor: HTMLElement | null; onPick: (fn: MeasureFn) => void; onClose: () => void }) {
  return (
    <Panel title={t('builder.measure_calc')} anchor={anchor} onClose={onClose}>
      <PanelBody>
        {MEASURE_FNS.map((fn) => (
          <OptionRow key={fn} onPick={() => onPick(fn)}>
            <BuilderIcon name="sum" className="text-muted" />
            {fnWord(fn)}
          </OptionRow>
        ))}
      </PanelBody>
    </Panel>
  );
}

interface MeasurePanelProps {
  anchor: HTMLElement | null;
  /** null for a new measure. */
  index: number | null;
  initial: BuilderMeasure;
  onSave: (measure: BuilderMeasure) => void;
  onRemove?: () => void;
  onBack?: () => void;
  onClose: () => void;
}

function columnOptions(env: ReturnType<typeof useBuilderEnv>, fn: ColumnMeasure['fn']): ColumnRef[] {
  return pickGroups(env.def, env.schema, 'measure', fn)
    .filter((group) => group.role !== 'related')
    .flatMap((group) => group.columns.map((column) => column.ref));
}

/** The column a changed function reads: the same one while it can, else the first it can. */
export function keptColumn(options: readonly ColumnRef[], current: ColumnRef | undefined): ColumnRef | undefined {
  return options.find((ref) => current !== undefined && sameRef(ref, current)) ?? options[0] ?? current;
}

function refText(ref: ColumnRef): string {
  return isComputedRef(ref) ? ref.computed : `${ref.table}.${ref.name}`;
}

function MeasureColumn({ options, current, onPick }: { options: ColumnRef[]; current: ColumnRef; onPick: (ref: ColumnRef) => void }) {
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
          dir="ltr"
          className={`${SELECT_CLASS} font-mono text-code`}
        >
          {options.map((ref, position) => (
            <option key={refText(ref)} value={position}>
              {refText(ref)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** The editor of a measure: the function, the column, and "الاسم في النتيجة". */
export function MeasurePanel({ anchor, index, initial, onSave, onRemove, onBack, onClose }: MeasurePanelProps) {
  const env = useBuilderEnv();
  const [measure, setMeasure] = useState<BuilderMeasure>(initial);
  const [named, setNamed] = useState(index !== null);
  const options = measure.fn === 'count' ? [] : columnOptions(env, measure.fn);
  const taken = takenResultNames(env.def, index === null ? {} : { measure: index });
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
    <Panel title={t('builder.measure_title')} anchor={anchor} onClose={onClose} onDone={done} {...(onBack === undefined ? {} : { onBack })}>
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
      <PanelFooter {...(onRemove === undefined ? {} : { onRemove })} onDone={done} doneDisabled={!ready} />
    </Panel>
  );
}
