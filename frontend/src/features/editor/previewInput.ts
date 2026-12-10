import type { ChartType, DashboardFilter, FilterValues, PreviewSource, PreviewSqlBody, QueryResult, VisualConfig } from '../../api/types';
import { isNumericColumn, resolveAxes } from '../dashboards/charts/axes';
import { filtersToSend } from '../dashboards/filters';

/**
 * Trial values from the filter chips. Blank values are left out, and a filter
 * left with none is left out too: the server treats it as having no value.
 */
export function trialValues(filters: readonly DashboardFilter[], given: FilterValues): FilterValues {
  const values: FilterValues = {};
  for (const filter of filters) {
    const filterValues = (given[filter.name] ?? []).map((value) => value.trim()).filter((value) => value !== '');
    if (filterValues.length > 0) {
      values[filter.name] = filterValues;
    }
  }
  return values;
}

/** The preview of SQL, or of a question the server writes the SQL of, with the trial values. */
export function toPreviewBody(source: string | PreviewSource, filters: readonly DashboardFilter[], given: FilterValues): PreviewSqlBody {
  const asked = typeof source === 'string' ? { sql: source } : source;
  return { ...asked, filters: filtersToSend(filters), values: trialValues(filters, given) };
}

/** KPI and table read the result as it is; the other types need an x column and value columns. */
export function needsAxes(type: ChartType): boolean {
  return type !== 'kpi' && type !== 'table';
}

/**
 * Any result column may go on the x axis. A saved x the result no longer has
 * stays listed, so it never vanishes without the admin removing it.
 */
export function xColumns(columns: readonly string[], visual: VisualConfig): string[] {
  return visual.x === null || columns.includes(visual.x) ? [...columns] : [...columns, visual.x];
}

/**
 * The columns for values or amounts: the numeric ones, in result order. A
 * saved choice stays listed whatever its type, and one the result lost
 * follows, so it is never dropped without the admin unticking it.
 */
export function valueColumns(result: QueryResult, saved: readonly string[]): string[] {
  const listed = result.columns.filter((column, index) => saved.includes(column) || isNumericColumn(result, index));
  const lost = saved.filter((column, index) => !result.columns.includes(column) && saved.indexOf(column) === index);
  return [...listed, ...lost];
}

/** Amount columns keep the order of `options`, as value columns do. */
export function toggleMoney(options: readonly string[], visual: VisualConfig, column: string, on: boolean): VisualConfig {
  const money = options.filter((option) => (option === column ? on : visual.money.includes(option)));
  return { ...visual, money };
}

/** Value columns keep the order of `options`, whatever order they were ticked in. */
export function toggleY(options: readonly string[], visual: VisualConfig, column: string, on: boolean): VisualConfig {
  const y = options.filter((option) => (option === column ? on : visual.y.includes(option)));
  return { ...visual, y };
}

/** The card's axes as the pickers show them: an empty axis shows the one the result picked. */
export interface ShownAxes {
  visual: VisualConfig;
  /** x is the pick, not a saved column. */
  autoX: boolean;
  /** y is the pick, not saved columns. */
  autoY: boolean;
}

/** Before a result arrives there is nothing to pick from, so the saved settings are shown as they are. */
export function shownAxes(result: QueryResult | null, type: ChartType, visual: VisualConfig): ShownAxes {
  if (result === null) {
    return { visual, autoX: false, autoY: false };
  }
  const axes = resolveAxes(result, type, visual);
  return { visual: { ...visual, x: axes.x, y: axes.y }, autoX: axes.autoX, autoY: axes.autoY };
}

function sameColumns(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((column, index) => column === b[index]);
}

/**
 * What a picker's change saves. An axis the change did not touch keeps its
 * saved value, so an automatic axis stays empty; a changed axis is saved in full.
 */
export function keepSaved(saved: VisualConfig, shown: VisualConfig, next: VisualConfig): VisualConfig {
  return {
    ...next,
    x: next.x === shown.x ? saved.x : next.x,
    y: sameColumns(next.y, shown.y) ? saved.y : next.y,
  };
}

/** The axes back to automatic: empty x and no value columns. The other settings stay. */
export function clearAxes(visual: VisualConfig): VisualConfig {
  return { ...visual, x: null, y: [] };
}
