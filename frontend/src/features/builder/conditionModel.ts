import type { BuilderCondition, ColumnRef, ConditionOp, LastCondition, LastUnit } from '../../api/builder';
import type { ColumnKind } from './columnKind';

/** The operations a person can pick for a column of each kind, in the order the editor lists them. */
export const OPS_BY_KIND: Record<ColumnKind, ConditionOp[]> = {
  text: ['is', 'is_not', 'contains', 'starts_with', 'empty', 'not_empty'],
  number: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'null', 'not_null'],
  date: ['last', 'between', 'on', 'before', 'after', 'null', 'not_null'],
  other: ['null', 'not_null'],
};

export type PresetId =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'last_90_days'
  | 'this_month'
  | 'last_month'
  | 'last_12_months'
  | 'this_year';

interface Preset {
  id: PresetId;
  unit: LastUnit;
  count: number;
  current: boolean;
}

/**
 * The nine buttons of the design, each written as a `last` period. "آخر 30 يوماً" is today and the 29
 * days before it, as in find.md; "آخر 12 شهراً" is this month and the 11 before it.
 */
export const PRESETS: readonly Preset[] = [
  { id: 'today', unit: 'day', count: 1, current: true },
  { id: 'yesterday', unit: 'day', count: 1, current: false },
  { id: 'last_7_days', unit: 'day', count: 7, current: true },
  { id: 'last_30_days', unit: 'day', count: 30, current: true },
  { id: 'last_90_days', unit: 'day', count: 90, current: true },
  { id: 'this_month', unit: 'month', count: 1, current: true },
  { id: 'last_month', unit: 'month', count: 1, current: false },
  { id: 'last_12_months', unit: 'month', count: 12, current: true },
  { id: 'this_year', unit: 'year', count: 1, current: true },
];

export function presetCondition(column: ColumnRef, id: PresetId): LastCondition {
  const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[3];
  return { column, op: 'last', unit: preset?.unit ?? 'day', count: preset?.count ?? 30, current: preset?.current ?? true };
}

/** The button a `last` condition is, or null when it is some other period. */
export function presetOf(condition: LastCondition): PresetId | null {
  const found = PRESETS.find((p) => p.unit === condition.unit && p.count === condition.count && p.current === condition.current);
  return found?.id ?? null;
}

export function isFilterOp(op: ConditionOp): boolean {
  return op === 'filter' || op === 'filter_range' || op === 'filter_month';
}

/** The first operation of the column's kind, with nothing typed yet. */
export function defaultCondition(column: ColumnRef, kind: ColumnKind): BuilderCondition {
  switch (kind) {
    case 'text':
      return { column, op: 'is', values: [] };
    case 'number':
      return { column, op: 'eq', values: [] };
    case 'date':
      return presetCondition(column, 'last_30_days');
    case 'other':
      return { column, op: 'null' };
  }
}

const LIST_OPS: ConditionOp[] = ['is', 'is_not', 'eq', 'ne'];
export const isListOp = (op: ConditionOp): boolean => LIST_OPS.includes(op);
const ONE_VALUE_OPS: ConditionOp[] = ['contains', 'starts_with', 'gt', 'gte', 'lt', 'lte', 'on', 'before', 'after'];
const NO_VALUE_OPS: ConditionOp[] = ['empty', 'not_empty', 'null', 'not_null'];

function oldValues(condition: BuilderCondition): string[] {
  return 'values' in condition ? condition.values : [];
}

/** The same column under another operation: it keeps the values the new operation can still hold. */
export function withOp(condition: BuilderCondition, op: ConditionOp): BuilderCondition {
  const { column } = condition;
  const values = oldValues(condition);
  if (isListOp(op)) {
    return { column, op: op as 'is', values };
  }
  if (ONE_VALUE_OPS.includes(op)) {
    return { column, op: op as 'gt', values: values.slice(0, 1) };
  }
  if (NO_VALUE_OPS.includes(op)) {
    return { column, op: op as 'null' };
  }
  switch (op) {
    case 'between':
      return { column, op, values: values.slice(0, 2) };
    case 'last':
      return condition.op === 'last' ? condition : presetCondition(column, 'last_30_days');
    case 'filter_range':
      return { column, op, from: null, to: null };
    default:
      return { column, op: op as 'filter', filter: '' };
  }
}

/** The condition with the value that stands typed in its field and was not added to its list. */
export function withTyped(condition: BuilderCondition, typed: string): BuilderCondition {
  const values = oldValues(condition);
  if (typed === '' || values.includes(typed) || !isListOp(condition.op)) {
    return condition;
  }
  return { column: condition.column, op: condition.op as 'is', values: [...values, typed] };
}

/** Typed values of a list condition, without the empty ones. */
export function listValues(condition: BuilderCondition): string[] {
  return oldValues(condition).filter((value) => value !== '');
}
