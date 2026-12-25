import type { Dispatch, SetStateAction } from 'react';

import type { BuilderBreakdown, BuilderDef, BuilderJoin, ColumnMeasure, ComputedColumn } from '../../api/builder';
import { t } from '../../i18n';
import { BreakdownPanel } from './BreakdownPanel';
import { BuilderEnvProvider, useBuilderEnv, type BuilderEnv } from './BuilderContext';
import type { PickedColumn } from './columnActions';
import { ColumnPanel } from './ColumnPanel';
import { ColumnsPanel } from './ColumnsPanel';
import { columnInfo } from './columnInfo';
import { ComputedPanel } from './ComputedPanel';
import { ConditionPanel } from './ConditionPanel';
import { defaultCondition } from './conditionModel';
import { defaultBreakdownName, defaultMeasureName } from './defaultNames';
import * as ops from './defOps';
import { JoinAddPanel, JoinEditPanel } from './JoinPanels';
import { MeasureFnPanel, MeasurePanel, type MeasureFn } from './MeasurePanels';
import { LimitPanel, SortPanel } from './OrderPanels';
import type { PanelState } from './panelState';
import { rowsOf } from './starters';
import { TablePanel } from './TablePanel';
import type { ValueSuggestions } from './useValueSuggestions';
import { validateBuilderDef } from './validate';

/** The open panel and the pill it came from. */
export interface OpenState {
  state: PanelState;
  anchor: HTMLElement | null;
}

interface RouterProps {
  open: OpenState;
  setOpen: Dispatch<SetStateAction<OpenState | null>>;
  /** The question changed: a panel's "تم" or its "إزالة". */
  onDef: (def: BuilderDef) => void;
  suggestions: ValueSuggestions;
}

/** The question with the related table of a just-picked column already joined, as that column's panel must see it. */
function withJoin(def: BuilderDef, join: BuilderJoin | null): BuilderDef {
  return join === null ? def : ops.saveJoin(def, null, join);
}

/** What the panels of one flow share: how to move to another panel from the same pill, and how to finish. */
function useFlow({ open, setOpen, onDef }: RouterProps) {
  const env = useBuilderEnv();
  return {
    env,
    anchor: open.anchor,
    go: (state: PanelState) => setOpen({ state, anchor: open.anchor }),
    close: () => setOpen(null),
    done: (next: BuilderDef) => {
      onDef(next);
      setOpen(null);
    },
  };
}

/** The pickers a new condition, measure or breakdown starts from. */
function ColumnPickers(props: RouterProps) {
  const { env, anchor, go, close } = useFlow(props);
  const { state } = props.open;
  const kindOf = ({ ref, join }: PickedColumn) => columnInfo(withJoin(env.def, join), env.schema, ref)?.kind ?? 'other';
  const taken = ops.takenResultNames(env.def);
  if (state.kind === 'cond-pick') {
    const pick = (picked: PickedColumn) => go({ kind: 'cond', index: null, draft: defaultCondition(picked.ref, kindOf(picked)), join: picked.join });
    return <ColumnPanel anchor={anchor} title={t('builder.condition_pick')} purpose="condition" onPick={pick} onClose={close} />;
  }
  if (state.kind === 'measure-pick') {
    const fn: ColumnMeasure['fn'] = state.fn;
    const pick = ({ ref, join }: PickedColumn) =>
      go({ kind: 'measure', index: null, draft: { fn, column: ref, as: defaultMeasureName({ fn, column: ref }, taken) }, join });
    return <ColumnPanel anchor={anchor} title={t('builder.measure_pick')} purpose="measure" fn={fn} onPick={pick} onBack={() => go({ kind: 'measure-fn' })} onClose={close} />;
  }
  if (state.kind === 'break-pick') {
    const pick = (picked: PickedColumn) => {
      const base: Pick<BuilderBreakdown, 'column' | 'bucket'> = { column: picked.ref, bucket: kindOf(picked) === 'date' ? 'month' : null };
      go({ kind: 'break', index: null, draft: { ...base, as: defaultBreakdownName(base, taken) }, join: picked.join });
    };
    return <ColumnPanel anchor={anchor} title={t('builder.breakdown_pick')} purpose="breakdown" onPick={pick} onClose={close} />;
  }
  return null;
}

function saveCalculation(env: BuilderEnv, index: number | null, column: ComputedColumn) {
  const next = ops.saveComputed(env.def, index, column);
  if (index !== null || ops.hasSummary(next)) return next;
  const base = env.schema.tables.find((t) => t.name === next.table);
  const columns = next.columns.length ? next.columns : base?.columns.map(({ name }) => ({ table: next.table, name }));
  if (!columns || columns.length >= 200) return next;
  const expanded = { ...next, columns: [...columns, { computed: column.name }] };
  return validateBuilderDef(expanded).length ? next : expanded;
}

/** Only add unambiguous fields to a new projection. Keep an explicit selection intact. */
function addTable(env: BuilderEnv, join: BuilderJoin) {
  const next = ops.saveJoin(env.def, null, join);
  if (ops.hasSummary(next) || next.columns.length || next.joins.length !== 1) return next;
  const table = env.schema.tables.find((item) => item.name === next.table);
  const related = env.schema.tables.find((item) => item.name === join.table);
  if (!table || !related || table.columns.length >= 200) return next;
  const base = table.columns.map(({ name }) => ({ table: table.name, name }));
  const extra = related.columns.filter((field) => !field.primary_key && /^(?:name|title|city|category|region|label|country|full_name|display_name)$/i.test(field.name) && !base.some((c) => c.name === field.name)
    && ['varchar', 'char', 'enum'].includes(field.type.toLowerCase())).slice(0, Math.min(3, 200 - base.length));
  if (!extra.length) return next;
  const expanded = { ...next, columns: [...base, ...extra.map(({ name }) => ({ table: related.name, name }))] };
  return validateBuilderDef(expanded).length ? next : expanded;
}

function DataPanels(props: RouterProps) {
  const { env, anchor, close, done } = useFlow(props);
  const { def } = env;
  const { state } = props.open;
  switch (state.kind) {
    case 'table':
      return <TablePanel anchor={anchor} current={def.table} hasChoices={!ops.isBare(def)} onPick={(table) => done(table === def.table ? def : rowsOf(table, env.schema))} onClose={close} />;
    case 'join-add':
      return <JoinAddPanel anchor={anchor} onAdd={(join) => done(addTable(env, join))} onClose={close} />;
    case 'join-edit': {
      const index = state.index;
      const join = def.joins[index];
      return join === undefined ? null : (
        <JoinEditPanel anchor={anchor} index={index} join={join} onChange={(next) => done(ops.saveJoin(def, index, next))} onRemove={() => done(ops.removeJoin(def, index))} onClose={close} />
      );
    }
    case 'computed': {
      const index = state.index;
      return (
        <ComputedPanel
          anchor={anchor}
          index={index}
          onSave={(column) => done(saveCalculation(env, index, column))}
          {...(index === null ? {} : { onRemove: () => done(ops.removeComputed(def, index)) })}
          onClose={close}
        />
      );
    }
    case 'columns':
      return <ColumnsPanel anchor={anchor} columns={def.columns} onSave={(columns) => done(ops.setColumns(def, columns))} onClose={close} />;
    default:
      return null;
  }
}

/** A new measure starts from its function; a count has no column, so it goes straight to its editor. */
function startMeasure(env: BuilderEnv, fn: MeasureFn): PanelState {
  if (fn === 'count') {
    return { kind: 'measure', index: null, draft: { fn: 'count', as: defaultMeasureName({ fn: 'count' }, ops.takenResultNames(env.def)) }, join: null };
  }
  return { kind: 'measure-pick', fn };
}

/**
 * The editors of a condition, a measure and a breakdown, each with a step back to its picker when it is new.
 * Their `def` already has the related table joined (see `PanelRouter`), so saving the choice saves the join too.
 */
function ChoicePanels(props: RouterProps) {
  const { env, anchor, go, close, done } = useFlow(props);
  const { def } = env;
  const { state } = props.open;
  const end = (index: number | null, remove: () => BuilderDef, picker: PanelState) =>
    index === null ? { onBack: () => go(picker) } : { onRemove: () => done(remove()) };
  switch (state.kind) {
    case 'cond': {
      const index = state.index;
      return (
        <ConditionPanel
          anchor={anchor}
          index={index}
          initial={state.draft}
          suggestions={props.suggestions}
          onSave={(condition) => done(ops.saveCondition(def, index, condition))}
          {...end(index, () => ops.removeCondition(def, index ?? 0), { kind: 'cond-pick' })}
          onClose={close}
        />
      );
    }
    case 'measure-fn':
      return <MeasureFnPanel anchor={anchor} onPick={(fn) => go(startMeasure(env, fn))} onClose={close} />;
    case 'measure': {
      const index = state.index;
      return (
        <MeasurePanel
          anchor={anchor}
          index={index}
          initial={state.draft}
          onSave={(measure) => done(ops.saveMeasure(def, index, measure))}
          {...end(index, () => ops.removeMeasure(def, index ?? 0), { kind: 'measure-fn' })}
          onClose={close}
        />
      );
    }
    case 'break': {
      const index = state.index;
      return (
        <BreakdownPanel
          anchor={anchor}
          index={index}
          initial={state.draft}
          onSave={(breakdown, reading) => done(ops.withReading(ops.saveBreakdown(def, index, breakdown), reading))}
          {...end(index, () => ops.removeBreakdown(def, index ?? 0), { kind: 'break-pick' })}
          onClose={close}
        />
      );
    }
    default:
      return null;
  }
}

/** The sort and the limit of the last step. */
function OrderingPanels(props: RouterProps) {
  const { env, anchor, close, done } = useFlow(props);
  const { def } = env;
  const { state } = props.open;
  if (state.kind === 'sort') {
    const index = state.index;
    return (
      <SortPanel
        anchor={anchor}
        index={index}
        initial={state.draft}
        onSave={(sort) => done(ops.saveSort(def, index, sort))}
        {...(index === null ? {} : { onRemove: () => done(ops.removeSort(def, index)) })}
        onClose={close}
      />
    );
  }
  if (state.kind === 'limit') {
    return <LimitPanel anchor={anchor} limit={def.limit} onSave={(limit) => done(ops.setLimit(def, limit))} onClose={close} />;
  }
  return null;
}

function pendingJoin(state: PanelState): BuilderJoin | null {
  return 'join' in state ? state.join : null;
}

/** Whichever picker or editor is open, drawn over the page. */
export function PanelRouter(props: RouterProps) {
  const env = useBuilderEnv();
  const seen: BuilderEnv = { ...env, def: withJoin(env.def, pendingJoin(props.open.state)) };
  return (
    <BuilderEnvProvider value={seen}>
      <DataPanels {...props} />
      <ColumnPickers {...props} />
      <ChoicePanels {...props} />
      <OrderingPanels {...props} />
    </BuilderEnvProvider>
  );
}
