import { apiGet, apiSend } from './client';

// These types match `BuilderDef` in bi-store (PROJECT_PLAN section 8, "منشئ الأسئلة").
// The server stores the shape with `deny_unknown_fields`, so a field that does not
// belong to an operation must be absent, not null.

export interface TableColumnRef {
  table: string;
  name: string;
}

export interface ComputedColumnRef {
  computed: string;
}

export type ColumnRef = TableColumnRef | ComputedColumnRef;

/** A sort by an output name (`as`) of the summary. */
export interface ResultRef {
  result: string;
}

export type JoinKind = 'left' | 'inner' | 'right_outer';
export const COMPARISONS = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;
export type Comparison = keyof typeof COMPARISONS;

export interface BuilderJoin {
  table: string;
  kind: JoinKind;
  /** The base table, or a table joined earlier. */
  from: string;
  /** A column of `from`. */
  column: string;
  /** A column of `table`. */
  ref_column: string;
  comparison?: Comparison;
  and?: { column: string; ref_column: string; comparison?: Comparison }[];
}

export type ComputedType = 'number' | 'text' | 'date';

export interface ComputedColumn {
  name: string;
  /** One-row SQL, already quoted by the person who wrote it. */
  expr: string;
  type: ComputedType;
}

/** Values are strings always, as filter values are. */
export interface ListCondition {
  column: ColumnRef;
  op: 'is' | 'is_not' | 'eq' | 'ne';
  values: string[];
}

export interface OneValueCondition {
  column: ColumnRef;
  op: 'contains' | 'starts_with' | 'gt' | 'gte' | 'lt' | 'lte' | 'on' | 'before' | 'after';
  values: string[];
}

/** Two numbers, or two dates (both days included). */
export interface BetweenCondition {
  column: ColumnRef;
  op: 'between';
  values: string[];
}

export interface NoValueCondition {
  column: ColumnRef;
  op: 'empty' | 'not_empty' | 'null' | 'not_null';
}

export type LastUnit = 'day' | 'month' | 'quarter' | 'year';

/** The last `count` units; `current` says whether the running unit is the first of them. */
export interface LastCondition {
  column: ColumnRef;
  op: 'last';
  unit: LastUnit;
  count: number;
  current: boolean;
}

/** Tied to a text or number dashboard filter. */
export interface FilterCondition {
  column: ColumnRef;
  op: 'filter';
  filter: string;
}

/** Tied to a pair of date filters; at least one of the two. */
export interface FilterRangeCondition {
  column: ColumnRef;
  op: 'filter_range';
  from?: string | null;
  to?: string | null;
}

/** Tied to a date filter that picks one month. */
export interface FilterMonthCondition {
  column: ColumnRef;
  op: 'filter_month';
  filter: string;
}

export type BuilderCondition =
  | ListCondition
  | OneValueCondition
  | BetweenCondition
  | NoValueCondition
  | LastCondition
  | FilterCondition
  | FilterRangeCondition
  | FilterMonthCondition;

export type ConditionOp = BuilderCondition['op'];

export interface CountMeasure {
  fn: 'count';
  as: string;
}

export interface ColumnMeasure {
  fn: 'distinct' | 'sum' | 'avg' | 'min' | 'max' | 'stddev';
  column: ColumnRef;
  as: string;
}

export type BuilderMeasure = CountMeasure | ColumnMeasure;

export type Bucket = 'day' | 'week' | 'month' | 'quarter' | 'year';

export interface BuilderBreakdown {
  column: ColumnRef;
  /** null for a column that is not grouped by time. */
  bucket: Bucket | null;
  as: string;
}

export interface BuilderSort {
  by: ResultRef | ColumnRef;
  dir: 'asc' | 'desc';
}

export interface BuilderDef {
  version: 1;
  source?: BuilderDef;
  any_of?: number;
  running?: boolean;
  bin_width?: number;
  table: string;
  joins: BuilderJoin[];
  computed: ComputedColumn[];
  conditions: BuilderCondition[];
  measures: BuilderMeasure[];
  breakdowns: BuilderBreakdown[];
  /** Row columns when there is no summary; [] means every column of the base table. */
  columns: ColumnRef[];
  sort: BuilderSort[];
  /** null, or 1 to 1000000. */
  limit: number | null;
}

/** One column's name, as the admin wrote it. */
export interface ColumnLabel {
  name: string;
  label: string;
}

/** `label` is null when only the columns have names. */
export interface TableLabels {
  name: string;
  label: string | null;
  columns: ColumnLabel[];
}

/** GET /projects/:id/labels */
export interface ProjectLabels {
  tables: TableLabels[];
}

/** The body of PUT /admin/projects/:id/labels/:table: it replaces the table's names and its columns' names. */
export interface TableLabelsInput {
  label: string | null;
  columns: ColumnLabel[];
}

export function fetchLabels(projectId: number, signal?: AbortSignal): Promise<ProjectLabels> {
  return apiGet<ProjectLabels>(`/projects/${String(projectId)}/labels`, signal);
}

export async function saveTableLabels(
  projectId: number,
  table: string,
  input: TableLabelsInput,
): Promise<TableLabels | null> {
  return apiSend<TableLabels>(
    'PUT',
    `/admin/projects/${String(projectId)}/labels/${encodeURIComponent(table)}`,
    input,
  );
}

export interface TableColumn {
  name: string;
  label?: string;
  width?: number;
  hidden: boolean;
  values?: Record<string, string>;
}
