import type { BuilderBreakdown, BuilderDef, BuilderMeasure, ColumnRef } from '../../api/builder';
import type { ChartType, Schema } from '../../api/types';
import { columnKind, isDecimal } from './columnKind';
import { isComputedRef } from './refs';

/** Why a type was suggested; the editor turns it into the sentence under "العرض". */
export type VisualReason =
  | 'date_breakdown'
  | 'category_breakdown'
  | 'single_measure'
  | 'two_breakdowns'
  | 'several_measures'
  | 'no_summary';

export interface VisualSuggestion {
  type: ChartType;
  reason: VisualReason;
  /** The first breakdown's name in the result, for charts with an x axis. */
  x: string | null;
  /** The first measure's name in the result. */
  y: string[];
  /** The columns that are amounts of money. */
  money: string[];
}

function typeOf(schema: Schema, ref: Extract<ColumnRef, { table: string }>): string | undefined {
  const table = schema.tables.find((t) => t.name === ref.table);
  return table?.columns.find((column) => column.name === ref.name)?.type;
}

function isDateColumn(def: BuilderDef, schema: Schema, ref: ColumnRef): boolean {
  if (isComputedRef(ref)) {
    return def.computed.find((c) => c.name === ref.computed)?.type === 'date';
  }
  const type = typeOf(schema, ref);
  return type !== undefined && columnKind(type) === 'date';
}

function isDateBreakdown(def: BuilderDef, schema: Schema, breakdown: BuilderBreakdown): boolean {
  return breakdown.bucket !== null || isDateColumn(def, schema, breakdown.column);
}

/** Sums, averages, minimums and maximums of DECIMAL columns and of computed numbers are amounts. */
function isMoney(def: BuilderDef, schema: Schema, measure: BuilderMeasure): boolean {
  if (measure.fn === 'count' || measure.fn === 'distinct') {
    return false;
  }
  const { column } = measure;
  if (isComputedRef(column)) {
    return def.computed.find((c) => c.name === column.computed)?.type === 'number';
  }
  const type = typeOf(schema, column);
  return type !== undefined && isDecimal(type);
}

/** The amounts among plain rows' columns. A later stage's columns are results, whose types do not say what they are. */
function moneyColumns(def: BuilderDef, schema: Schema): string[] {
  if (def.source) return [];
  const table = schema.tables.find((item) => item.name === def.table);
  const refs: ColumnRef[] = def.columns.length > 0 ? def.columns : (table?.columns ?? []).map(({ name }) => ({ table: def.table, name }));
  return refs.flatMap((ref) => (isComputedRef(ref) || !isDecimal(typeOf(schema, ref) ?? '') ? [] : [ref.name]));
}

function choose(def: BuilderDef, schema: Schema): Pick<VisualSuggestion, 'type' | 'reason'> {
  const { measures, breakdowns } = def;
  if (measures.length + breakdowns.length === 0) {
    return { type: 'table', reason: 'no_summary' };
  }
  if (breakdowns.length >= 2) {
    return { type: 'table', reason: 'two_breakdowns' };
  }
  const [only] = breakdowns;
  if (only !== undefined) {
    return isDateBreakdown(def, schema, only)
      ? { type: 'line', reason: 'date_breakdown' }
      : { type: 'bar', reason: 'category_breakdown' };
  }
  return measures.length === 1
    ? { type: 'kpi', reason: 'single_measure' }
    : { type: 'table', reason: 'several_measures' };
}

/** The chart type the question's shape calls for (docs/design/builder.md), with the columns it reads. */
export function suggestVisual(def: BuilderDef, schema: Schema): VisualSuggestion {
  const { type, reason } = choose(def, schema);
  const charted = type === 'line' || type === 'bar' || type === 'kpi';
  const first = def.measures[0];
  return {
    type,
    reason,
    x: type === 'line' || type === 'bar' ? (def.breakdowns[0]?.as ?? null) : null,
    y: charted && first !== undefined ? [first.as] : [],
    money: reason === 'no_summary' ? moneyColumns(def, schema) : def.measures.filter((m) => isMoney(def, schema, m)).map((m) => m.as),
  };
}
