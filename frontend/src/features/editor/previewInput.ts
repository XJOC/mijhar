import type { ChartType, DashboardFilter, PreviewSqlBody, VisualConfig } from '../../api/types';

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
 * The columns the axes may use: those of the last good preview, followed by
 * saved ones the result no longer has, so a saved choice never vanishes
 * from the list without the admin removing it.
 */
export function axisColumns(columns: readonly string[], visual: VisualConfig): string[] {
  const saved = [...(visual.x === null ? [] : [visual.x]), ...visual.y];
  const missing = saved.filter((column, index) => !columns.includes(column) && saved.indexOf(column) === index);
  return [...columns, ...missing];
}

/** Any result column may hold amounts; saved ones the result no longer has stay listed. */
export function moneyColumns(columns: readonly string[], visual: VisualConfig): string[] {
  return [...columns, ...visual.money.filter((column) => !columns.includes(column))];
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
