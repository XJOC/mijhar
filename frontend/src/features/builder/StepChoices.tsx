import type { ReactNode } from 'react';

import type { ShelfColumn, Zone } from './columnActions';
import * as ops from './defOps';
import { t, type MessageKey } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { sourceKey, type Missing } from './missing';
import { MissingNotes } from './MissingNotes';
import type { PanelState } from './panelState';
import { AddButton, Pill } from './Pill';
import type { RowsProps } from './QuestionPanel';
import { RowDrop } from './RowDrop';
import { ConditionWords, BreakdownWords, MeasureWords, SortWords } from './PillWords';
import { sortTargets } from './sortWords';
import { inOpeningOrder } from './starters';
import { Pills } from './StepSection';
import { Hint } from './ui';

interface RowProps extends RowsProps {
  moving: ShelfColumn | null;
}

/** What holds the choices of a row that are gone, by the key each pill goes by. */
const goneKeys = (missing: readonly Missing[]) => new Set(missing.map((item) => sourceKey(item.source)));

interface ChoicesProps<T> extends RowProps {
  zone: Exclude<Zone, 'sort'>;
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
  children?: ReactNode;
}

/** A row of one kind of choice: a pill for each, and the way to one more. */
function Choices<T>({ zone, items, editor, without, words, removeLabel, add, notes, children, openKey, onOpen, missing, moving }: ChoicesProps<T>) {
  const gone = goneKeys(missing);
  return (
    <RowDrop zone={zone} moving={moving} onOpen={onOpen}>
      <Pills>
        {items.map((item, index) => {
          const key = `${zone}:${String(index)}`;
          return (
            <Pill key={key} linkKey={key} open={openKey === key} bad={gone.has(key)} remove={{ label: t(removeLabel), run: () => without(index) }} onOpen={(anchor) => onOpen(editor(item, index), anchor)}>
              {words(item, gone.has(key))}
            </Pill>
          );
        })}
        <AddButton onOpen={(anchor) => onOpen(add.opens, anchor)}>{t(items.length > 0 ? add.another : add.first)}</AddButton>
      </Pills>
      {children}
      <MissingNotes missing={missing} kinds={notes} />
    </RowDrop>
  );
}

const QUIET_SELECT = 'h-field max-w-full rounded-sm bg-transparent px-2 text-control text-ink-2 hover:bg-nav-hover hover:text-ink';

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

export function ConditionRow(props: RowProps) {
  const { def, onDef } = useBuilderEnv();
  return (
    <Choices {...props} zone="condition" items={def.conditions} notes={['condition']} removeLabel="desk.remove_condition"
      editor={(draft, index) => ({ kind: 'cond', index, draft, join: null })}
      without={(index) => onDef?.(ops.removeCondition(def, index))}
      words={(condition, gone) => <ConditionWords condition={condition} gone={gone} />}
      add={{ opens: { kind: 'cond-pick' }, first: 'builder.condition_add', another: 'builder.condition_another' }}>
      <ConditionsMode />
    </Choices>
  );
}

export function MeasureRow(props: RowProps) {
  const { def, onDef } = useBuilderEnv();
  return (
    <Choices {...props} zone="measure" items={def.measures} notes={['measure', 'column']} removeLabel="desk.remove_measure"
      editor={(draft, index) => ({ kind: 'measure', index, draft, join: null })}
      without={(index) => onDef?.(ops.removeMeasure(def, index))}
      words={(measure, gone) => <MeasureWords measure={measure} gone={gone} />}
      add={{ opens: { kind: 'measure-fn' }, first: 'builder.measure_add', another: 'builder.measure_another' }} />
  );
}

export function BreakdownRow(props: RowProps) {
  const { def, onDef } = useBuilderEnv();
  return (
    <Choices {...props} zone="breakdown" items={def.breakdowns} notes={['breakdown']} removeLabel="desk.remove_breakdown"
      editor={(draft, index) => ({ kind: 'break', index, draft, join: null })}
      without={(index) => onDef?.(ops.removeBreakdown(def, index))}
      words={(breakdown, gone) => <BreakdownWords breakdown={breakdown} gone={gone} />}
      add={{ opens: { kind: 'break-pick' }, first: 'builder.breakdown_add', another: 'builder.breakdown_another' }} />
  );
}

/** The order and how much of the answer is shown, each a pill that always has an answer. */
export function SortRow({ openKey, onOpen, missing, moving }: RowProps) {
  const env = useBuilderEnv();
  const { def } = env;
  const gone = goneKeys(missing);
  const things = sortTargets(env).length;
  // One number has no order, unless one was left on it, which must stay in reach to be removed.
  const lone = def.measures.length === 1 && def.breakdowns.length === 0 && def.sort.length === 0 && def.limit === null;
  // A second order settles ties, which takes a first one somebody chose, and more to choose from than the number and
  // what it is split by.
  const more = def.sort.length === 0 ? things > 0 : !inOpeningOrder(def, env.schema) && things > Math.max(2, def.sort.length);
  return (
    <RowDrop zone="sort" moving={moving} onOpen={onOpen}>
      {lone ? <p className="flex min-h-field items-center text-control text-ink-2">{t('desk.one_number')}</p> : (
        <Pills>
          {def.sort.map((sort, index) => {
            const key = `sort:${String(index)}`;
            return (
              <Pill key={key} select linkKey={key} open={openKey === key} bad={gone.has(key)} onOpen={(anchor) => onOpen({ kind: 'sort', index, draft: sort }, anchor)}>
                <SortWords sort={sort} gone={gone.has(key)} />
              </Pill>
            );
          })}
          <Pill select linkKey="limit" open={openKey === 'limit'} onOpen={(anchor) => onOpen({ kind: 'limit' }, anchor)}>
            {def.limit === null ? t('desk.all_results') : t('desk.first_results').replace('{count}', def.limit.toLocaleString('en-US'))}
          </Pill>
          {more && (
            <AddButton onOpen={(anchor) => onOpen({ kind: 'sort', index: null, draft: { by: { result: '' }, dir: 'desc' } }, anchor)}>
              {t(def.sort.length > 0 ? 'desk.sort_another' : 'builder.sort_add')}
            </AddButton>
          )}
        </Pills>
      )}
      <MissingNotes missing={missing} kinds={['sort']} />
    </RowDrop>
  );
}
