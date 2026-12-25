import type { ReactNode } from 'react';

import type { Zone } from './columnActions';
import * as ops from './defOps';
import { t, type MessageKey } from '../../i18n';
import { useBuilderEnv, type BuilderEnv } from './BuilderContext';
import { sourceKey, type Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import type { PanelState } from './panelState';
import { AddButton, Pill, QuickChoice } from './Pill';
import type { StepProps } from './QuestionSteps';
import { quickBreakdowns, quickConditions, quickMeasures, type QuickPick } from './quickPicks';
import { ConditionWords, BreakdownWords, MeasureWords, SortWords } from './PillWords';
import { sortTargets } from './sortWords';
import { inOpeningOrder } from './starters';
import { useStepsFace } from './stepsFace';
import { Pills, Step } from './Step';
import { Hint } from './ui';

/** What holds the choices of a step that are gone, by the key each pill goes by. */
const goneKeys = (missing: readonly Missing[]) => new Set(missing.map((item) => sourceKey(item.source)));

interface ChoicesProps<T> extends StepProps {
  name: Exclude<Zone, 'sort'>;
  items: readonly T[];
  /** Its editor, and the question without it. */
  editor: (item: T, index: number) => PanelState;
  without: (index: number) => void;
  words: (item: T, gone: boolean) => ReactNode;
  /** Said by each "×". */
  removeLabel: MessageKey;
  /** What the picker opens, and its words: with nothing chosen, then after a choice. */
  add: { opens: PanelState; first: MessageKey; another: MessageKey };
  notes: Parameters<typeof MissingNotes>[0]['kinds'];
  /** What an empty step on a page of steps offers, each one press away. */
  quick: (env: BuilderEnv) => QuickPick<T>[];
  children?: ReactNode;
}

/** A step of one kind of choice: a pill for each, and the way to one more. */
function Choices<T>({ name, items, editor, without, words, removeLabel, add, notes, quick, children, openKey, onOpen, missing }: ChoicesProps<T>) {
  const gone = goneKeys(missing);
  const empty = items.length === 0;
  const env = useBuilderEnv();
  const offers = useStepsFace() && empty ? quick(env) : [];
  const look = offers.length > 0 ? 'words' : 'wide';
  return (
    <Step name={name}>
      <Pills>
        {items.map((item, index) => {
          const key = `${name}:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} remove={{ label: t(removeLabel), run: () => without(index) }} onOpen={(anchor) => onOpen(editor(item, index), anchor)}>
              {words(item, gone.has(key))}
            </Pill>
          );
        })}
        {offers.map(({ item, def }, index) => <QuickChoice key={index} onPick={() => env.onDef?.(def)}>{words(item, false)}</QuickChoice>)}
        <AddButton look={empty ? look : 'mark'} onOpen={(anchor) => onOpen(add.opens, anchor)}>{t(empty ? add.first : add.another)}</AddButton>
      </Pills>
      {children}
      <MissingNotes missing={missing} kinds={notes} />
    </Step>
  );
}

const QUIET_SELECT = '-ms-2 h-field max-w-full self-start rounded-sm bg-transparent px-2 text-control text-ink-2 hover:bg-nav-hover hover:text-ink';

function ConditionsMode() {
  const { def, onDef } = useBuilderEnv();
  const fixed = def.conditions.filter((c) => !c.op.startsWith('filter')).length;
  if (fixed < 2) return def.conditions.length > 1 ? <Hint>{t('builder.conditions_all')}</Hint> : null;
  return <>
    <select className={QUIET_SELECT} aria-label={t('builder.conditions_mode')}
      value={def.any_of ? 'any' : 'all'} onChange={(event) => onDef?.(ops.withAlternatives(def, event.target.value === 'any'))}>
      <option value="all">{t('builder.conditions_all')}</option>
      <option value="any">{t('builder.conditions_any')}</option>
    </select>
    {fixed < def.conditions.length && <Hint>{t('builder.filter_note')}</Hint>}
  </>;
}

export function ConditionStep(props: StepProps) {
  const { def, onDef } = useBuilderEnv();
  return (
    <Choices {...props} name="condition" items={def.conditions} notes={['condition']} quick={quickConditions} removeLabel="desk.remove_condition"
      editor={(draft, index) => ({ kind: 'cond', index, draft, join: null })}
      without={(index) => onDef?.(ops.removeCondition(def, index))}
      words={(condition, gone) => <ConditionWords condition={condition} gone={gone} />}
      add={{ opens: { kind: 'pick', action: { zone: 'condition' } }, first: 'builder.condition_add', another: 'builder.condition_another' }}>
      <ConditionsMode />
    </Choices>
  );
}

export function MeasureStep(props: StepProps) {
  const { def, onDef } = useBuilderEnv();
  return (
    <Choices {...props} name="measure" items={def.measures} notes={['measure']} quick={quickMeasures} removeLabel="desk.remove_measure"
      editor={(_, index) => ({ kind: 'measure', index })}
      without={(index) => onDef?.(ops.removeMeasure(def, index))}
      words={(measure, gone) => <MeasureWords measure={measure} gone={gone} />}
      add={{ opens: { kind: 'measure-fn' }, first: 'builder.measure_add', another: 'builder.measure_another' }} />
  );
}

export function BreakdownStep(props: StepProps) {
  const { def, onDef } = useBuilderEnv();
  return (
    <Choices {...props} name="breakdown" items={def.breakdowns} notes={['breakdown']} quick={quickBreakdowns} removeLabel="desk.remove_breakdown"
      editor={(_, index) => ({ kind: 'break', index })}
      without={(index) => onDef?.(ops.removeBreakdown(def, index))}
      words={(breakdown, gone) => <BreakdownWords breakdown={breakdown} gone={gone} />}
      add={{ opens: { kind: 'pick', action: { zone: 'breakdown' } }, first: 'builder.breakdown_add', another: 'builder.breakdown_another' }} />
  );
}

/** The order of the answer, and how much of it is shown once somebody limits it. */
export function SortStep({ openKey, onOpen, missing }: StepProps) {
  const env = useBuilderEnv();
  const { def } = env;
  const gone = goneKeys(missing);
  const things = sortTargets(env).length;
  // One number has no order, unless one was left on it, which must stay in reach to be removed.
  if (def.measures.length === 1 && def.breakdowns.length === 0 && def.sort.length === 0 && def.limit === null) return null;
  // A second order settles ties, which takes a first one somebody chose, and more to choose from than the number and
  // what it is split by.
  const more = def.sort.length === 0 ? things > 0 : !inOpeningOrder(def, env.schema) && things > Math.max(2, def.sort.length);
  return (
    <Step name="sort">
      <Pills>
        {def.sort.map((sort, index) => {
          const key = `sort:${String(index)}`;
          return (
            <Pill key={key} select linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'sort', index }, anchor)}>
              <SortWords sort={sort} gone={gone.has(key)} />
            </Pill>
          );
        })}
        {def.limit !== null && (
          <Pill select linkKey="limit" open={openKey === 'limit'} onOpen={(anchor) => onOpen({ kind: 'limit' }, anchor)}>
            {t('desk.first_results').replace('{count}', def.limit.toLocaleString('en-US'))}
          </Pill>
        )}
        {more && (
          <AddButton look={def.sort.length > 0 ? 'mark' : 'words'} onOpen={(anchor) => onOpen(ops.hasSummary(def) ? { kind: 'sort-add' } : { kind: 'pick', action: { zone: 'sort', more: true } }, anchor)}>
            {t(def.sort.length > 0 ? 'desk.sort_another' : 'builder.sort_add')}
          </AddButton>
        )}
        {def.limit === null && <AddButton look="words" onOpen={(anchor) => onOpen({ kind: 'limit' }, anchor)}>{t('desk.limit_add')}</AddButton>}
      </Pills>
      <MissingNotes missing={missing} kinds={['sort']} />
    </Step>
  );
}
