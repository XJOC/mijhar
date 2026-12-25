import type { Dispatch, SetStateAction } from 'react';

import type { BuilderDef, BuilderJoin, ComputedColumn } from '../../api/builder';
import { BreakdownPanel } from './BreakdownPanel';
import { BuilderEnvProvider, useBuilderEnv, type BuilderEnv } from './BuilderContext';
import { applyColumnAction, countRows, type ActionResult } from './columnActions';
import { ColumnPanel } from './ColumnPanel';
import { ColumnsPanel } from './ColumnsPanel';
import { ComputedPanel } from './ComputedPanel';
import { ConditionPanel } from './ConditionPanel';
import * as ops from './defOps';
import { JoinAddPanel, JoinEditPanel } from './JoinPanels';
import { MeasureFnPanel, MeasurePanel } from './MeasurePanels';
import { LimitPanel, SortPanel, SortPickPanel } from './OrderPanels';
import type { PanelState } from './panelState';
import { sortKey, type SortTarget } from './sortWords';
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
  /** The question changed: a pick, a panel's "تم" or its "إزالة". */
  onDef: (def: BuilderDef) => void;
  suggestions: ValueSuggestions;
}

/** What the panels of one flow share: how to move to another panel from the same pill, and how to finish. */
function useFlow({ open, setOpen, onDef }: RouterProps) {
  const env = useBuilderEnv();
  const change = (next: BuilderDef) => {
    // "تم" over what nobody touched is no step to undo.
    if (JSON.stringify(next) !== JSON.stringify(env.def)) onDef(next);
  };
  return {
    env,
    anchor: open.anchor,
    go: (state: PanelState) => setOpen({ state, anchor: open.anchor }),
    close: () => setOpen(null),
    /** The answer follows, and the panel stays for more. */
    change,
    done: (next: BuilderDef) => {
      change(next);
      setOpen(null);
    },
  };
}

/**
 * The pickers a new choice starts from. One that lacks nothing changes the question at once, and its pill is there to
 * change it further; a condition goes on to the editor that asks for its value.
 */
function Pickers(props: RouterProps) {
  const { env, anchor, go, close, done } = useFlow(props);
  const { def, schema } = env;
  const { state } = props.open;
  const take = (result: ActionResult) => ('open' in result ? go(result.open) : done(result.def));
  if (state.kind === 'measure-fn') {
    return <MeasureFnPanel anchor={anchor} onPick={(fn) => (fn === 'count' ? take(countRows(def)) : go({ kind: 'pick', action: { zone: 'measure', fn } }))} onClose={close} />;
  }
  if (state.kind !== 'pick') return null;
  const { action } = state;
  return (
    <ColumnPanel
      anchor={anchor}
      action={action}
      onPick={(picked) => take(applyColumnAction(def, schema, picked, action))}
      {...(action.zone === 'measure' ? { onBack: () => go({ kind: 'measure-fn' }) } : {})}
      onClose={close}
    />
  );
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

/** The editors of a condition, a measure and a breakdown. */
function ChoicePanels(props: RouterProps) {
  const { env, anchor, go, close, change, done } = useFlow(props);
  const { def } = env;
  const { state } = props.open;
  switch (state.kind) {
    case 'cond': {
      const { index, draft } = state;
      return (
        <ConditionPanel
          anchor={anchor}
          index={index}
          initial={draft}
          suggestions={props.suggestions}
          onSave={(condition) => done(ops.saveCondition(def, index, condition))}
          {...(index === null ? { onBack: () => go({ kind: 'pick', action: { zone: 'condition' } }) } : { onRemove: () => done(ops.removeCondition(def, index)) })}
          onClose={close}
        />
      );
    }
    case 'measure': {
      const { index } = state;
      const measure = def.measures[index];
      return measure === undefined ? null : (
        <MeasurePanel
          anchor={anchor}
          index={index}
          measure={measure}
          onChange={(next) => change(ops.saveMeasure(def, index, next))}
          onRemove={() => done(ops.removeMeasure(def, index))}
          onClose={close}
        />
      );
    }
    case 'break': {
      const { index } = state;
      const breakdown = def.breakdowns[index];
      return breakdown === undefined ? null : (
        <BreakdownPanel
          anchor={anchor}
          index={index}
          breakdown={breakdown}
          onChange={(next, reading) => change(ops.withReading(ops.saveBreakdown(def, index, next), reading))}
          onRemove={() => done(ops.removeBreakdown(def, index))}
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
  const { env, anchor, go, close, change, done } = useFlow(props);
  const { def } = env;
  const { state } = props.open;
  if (state.kind === 'sort-add') {
    const pick = ({ key, by, dir }: SortTarget) => {
      const index = def.sort.findIndex((sort) => sortKey(sort.by) === key);
      if (index < 0) done(ops.saveSort(def, null, { by, dir }));
      else go({ kind: 'sort', index });
    };
    return <SortPickPanel anchor={anchor} onPick={pick} onClose={close} />;
  }
  if (state.kind === 'sort') {
    const { index } = state;
    const sort = def.sort[index];
    return sort === undefined ? null : (
      <SortPanel anchor={anchor} sort={sort} onChange={(next) => change(ops.saveSort(def, index, next))} onRemove={() => done(ops.removeSort(def, index))} onClose={close} />
    );
  }
  if (state.kind === 'limit') {
    return <LimitPanel anchor={anchor} limit={def.limit} onSave={(limit) => done(ops.setLimit(def, limit))} onClose={close} />;
  }
  return null;
}

/** Whichever picker or editor is open, drawn over the page. */
export function PanelRouter(props: RouterProps) {
  const env = useBuilderEnv();
  const { state } = props.open;
  // A new condition's editor sees the table its column came from as joined already, so saving it saves the join too.
  const joined = state.kind === 'cond' && state.join !== null ? ops.saveJoin(env.def, null, state.join) : env.def;
  return (
    <BuilderEnvProvider value={{ ...env, def: joined }}>
      <DataPanels {...props} />
      <Pickers {...props} />
      <ChoicePanels {...props} />
      <OrderingPanels {...props} />
    </BuilderEnvProvider>
  );
}
