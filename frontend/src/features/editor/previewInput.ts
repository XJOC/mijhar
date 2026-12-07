import type { ChartType, DashboardFilter, PreviewSqlBody, QueryResult, VisualConfig } from '../../api/types';
import { isNumericCell } from '../dashboards/charts/format';

/** What the admin typed for each filter, by name. A multiple filter holds one value per line. */
export type ValueTexts = Record<string, string>;

export function textToValues(text: string, multiple: boolean): string[] {
  const values = multiple ? text.split('\n') : [text];
  return values.map((value) => value.trim()).filter((value) => value !== '');
}

/** Filters left blank are left out: the server treats them as having no value. */
export function toPreviewBody(sql: string, filters: readonly DashboardFilter[], texts: ValueTexts): PreviewSqlBody {
  const values: Record<string, string[]> = {};
  for (const filter of filters) {
    const filterValues = textToValues(texts[filter.name] ?? '', filter.multiple);
    if (filterValues.length > 0) {
      values[filter.name] = filterValues;
    }
  }
  return { sql, filters: [...filters], values };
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
 * A column the chart can draw: every cell besides NULL is a number or
 * DECIMAL text. A column of only NULLs (or of no rows) passes, since its
 * type is unknown.
 */
function isNumericColumn(result: QueryResult, index: number): boolean {
  return result.rows.every((row) => {
    const cell = row[index] ?? null;
    return cell === null || isNumericCell(cell);
  });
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
