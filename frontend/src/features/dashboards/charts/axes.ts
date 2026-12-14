import type { ChartType, QueryResult, VisualConfig } from '../../../api/types';
import { isIdColumn, isNumericCell } from './format';

// DESIGN.md, Chart Palette: five slots, so five value columns at most.
const MAX_VALUES = 5;

/** The columns a card reads: the saved ones, and for what the settings left empty, the pick. */
export interface Axes {
  x: string | null;
  y: string[];
  /** x came from the pick, so the settings hold none (PROJECT_PLAN 6, "المحاور التلقائية"). */
  autoX: boolean;
  autoY: boolean;
}

// One verdict per column, made the first time a column is asked about and kept
// for as long as its result lives: a WeakMap entry goes with the result and
// holds one boolean per column, so there is nothing else to bound.
const verdicts = new WeakMap<QueryResult, (boolean | undefined)[]>();

/**
 * A column the chart can draw: every cell besides NULL is a number or DECIMAL
 * text. A column of only NULLs passes, since its type is unknown. The scan
 * stops at the first cell that is not a number, and a column is scanned once
 * per result however many cards and pickers ask.
 */
export function isNumericColumn(result: QueryResult, index: number): boolean {
  const known = verdicts.get(result) ?? [];
  verdicts.set(result, known);
  const verdict =
    known[index] ??
    result.rows.every((row) => {
      const cell = row[index] ?? null;
      return cell === null || isNumericCell(cell);
    });
  known[index] = verdict;
  return verdict;
}

interface Shape {
  /** How many value columns the type reads. */
  values: number;
  /** Whether it reads an x column: a gauge and a progress bar read one figure and no more. */
  x: boolean;
}

/** What a type reads, or null for one that reads no axes. */
function shapeOf(type: ChartType, visual: VisualConfig): Shape | null {
  switch (type) {
    case 'line':
    case 'bar':
    case 'area':
    case 'hbar':
    case 'combo':
      return { values: MAX_VALUES, x: true };
    case 'pie':
    case 'funnel':
      return { values: 1, x: true };
    case 'kpi':
      return visual.kpi_mode === 'series' ? { values: 1, x: true } : null;
    case 'gauge':
    case 'progress':
      return { values: 1, x: false };
    case 'pivot':
    case 'map':
    case 'sankey':
    case 'waterfall':
    case 'table':
      return null;
  }
}

/** The column a progress bar's goal reads: the value must not be the goal itself. */
function goalColumns(type: ChartType, visual: VisualConfig): string[] {
  return type === 'progress' && visual.goal !== undefined && 'column' in visual.goal ? [visual.goal.column] : [];
}

/** The first column that is not numeric, or the first column when all are; none of `taken`. */
function pickX(result: QueryResult, taken: readonly string[]): string | null {
  const free = result.columns.flatMap((name, index) => (taken.includes(name) ? [] : [{ name, index }]));
  const text = free.find(({ index }) => !isNumericColumn(result, index));
  return (text ?? free[0])?.name ?? null;
}

/** An automatic pie gets one measure. A numeric grouping key can precede
 * the count in a grouped result, so keep that key only as a fallback. */
function pickY(result: QueryResult, type: ChartType, limit: number, taken: readonly (string | null)[]): string[] {
  const picked: string[] = [];
  let identifier: string | undefined;
  for (const [index, name] of result.columns.entries()) {
    if (taken.includes(name) || picked.includes(name) || !isNumericColumn(result, index)) continue;
    if (type === 'pie' && isIdColumn(name)) {
      identifier ??= name;
      continue;
    }
    picked.push(name);
    if (picked.length === limit) break;
  }
  return picked.length === 0 && identifier !== undefined ? [identifier] : picked;
}

/** Whether a type reads axes under these settings: a table, and a KPI with one value, do not. */
export function readsAxes(type: ChartType, visual: VisualConfig): boolean {
  return shapeOf(type, visual) !== null;
}

/**
 * The axes a card draws (PROJECT_PLAN 6, "المحاور التلقائية"): an empty x or
 * an empty y means "automatic", and the browser picks it from the result. A
 * saved axis is never replaced, and the pick is never saved. A type that
 * reads no axes, and a result with no rows, pick nothing.
 */
export function resolveAxes(result: QueryResult, type: ChartType, visual: VisualConfig): Axes {
  const shape = shapeOf(type, visual);
  if (shape === null || result.rows.length === 0) {
    return { x: visual.x, y: visual.y, autoX: false, autoY: false };
  }
  const x = shape.x && visual.x === null ? pickX(result, visual.y) : visual.x;
  const y = visual.y.length === 0 ? pickY(result, type, shape.values, [x, ...goalColumns(type, visual)]) : visual.y;
  return { x, y, autoX: visual.x === null && x !== null, autoY: visual.y.length === 0 && y.length > 0 };
}
