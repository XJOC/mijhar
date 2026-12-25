import type { BuilderMeasure, ColumnMeasure, ColumnRef } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv, type BuilderEnv } from './BuilderContext';
import { columnInfo } from './columnInfo';
import { keysLast, pickGroups } from './columnPicker';
import { defaultMeasureName } from './defaultNames';
import { takenResultNames } from './defOps';
import { fnWord, MEASURE_FNS, type MeasureFn } from './fnWords';
import { refWords } from './labels';
import { Field, OptionRow, SELECT_CLASS } from './Options';
import { countWords, measureWords } from './outputNames';
import { Panel, PanelBody, PanelFooter } from './Panel';
import { sameRef } from './refs';
import { useResultName } from './ResultName';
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
  measure: BuilderMeasure;
  onChange: (measure: BuilderMeasure) => void;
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

function MeasureColumn({ fn, current, onPick }: { fn: ColumnMeasure['fn']; current: ColumnRef; onPick: (ref: ColumnRef) => void }) {
  const env = useBuilderEnv();
  const { def, schema, labels } = env;
  const offered = columnOptions(env, fn);
  // The one it reads stays in the list, though it may be a key that nobody would be offered to add up.
  const stays = !offered.some((ref) => sameRef(ref, current)) && columnInfo(def, schema, current) !== null;
  const options = stays ? [current, ...offered] : offered;
  const at = options.findIndex((ref) => sameRef(ref, current));
  return (
    <Field label={t('builder.measure_column')}>
      {(id) => (
        <select
          id={id}
          value={at < 0 ? '' : at}
          onChange={(event) => {
            const picked = options[Number(event.target.value)];
            if (picked !== undefined) {
              onPick(picked);
            }
          }}
          className={SELECT_CLASS}
        >
          {at < 0 && <option value="" disabled />}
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

/** The editor of a measure: the function and the column, which change the answer as they are picked, and its name in it. */
export function MeasurePanel({ anchor, index, measure, onChange, onRemove, onClose }: MeasurePanelProps) {
  const env = useBuilderEnv();
  const taken = takenResultNames(env.def, { measure: index });
  const name = useResultName(measure, measureWords(measure, env.def, env), taken);
  const current = 'column' in measure ? measure.column : undefined;
  // One that no column here fits is not offered.
  const fns = MEASURE_FNS.filter((fn) => fn === 'count' || fn === measure.fn || columnOptions(env, fn).length > 0);
  const pick = (next: BuilderMeasure) => onChange({ ...next, as: name.standing(defaultMeasureName(next, taken)) });
  const changeFn = (fn: MeasureFn) => {
    const column = fn === 'count' ? undefined : keptColumn(columnOptions(env, fn), current);
    pick(fn === 'count' || column === undefined ? { fn: 'count', as: measure.as } : { fn, column, as: measure.as });
  };
  const done = () => {
    if (!name.ready) return;
    onChange({ ...measure, as: name.toSave(defaultMeasureName(measure, taken)) });
    onClose();
  };
  return (
    <Panel title={t(STEP_TITLE.measure)} anchor={anchor} onClose={onClose} onDone={done}>
      <PanelBody>
        <Field label={t('builder.measure_fn')}>
          {(id) => (
            <select id={id} value={measure.fn} onChange={(event) => changeFn(event.target.value as MeasureFn)} className={SELECT_CLASS}>
              {fns.map((fn) => (
                <option key={fn} value={fn}>
                  {fnWord(fn)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {measure.fn !== 'count' && <MeasureColumn fn={measure.fn} current={measure.column} onPick={(column) => pick({ ...measure, column })} />}
        {name.field}
      </PanelBody>
      <PanelFooter onRemove={onRemove} onDone={done} doneDisabled={!name.ready} />
    </Panel>
  );
}
