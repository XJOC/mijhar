import type { ChartType, DashboardFilter, QueryResult, VisualConfig } from '../../api/types';
import type { MessageKey } from '../../i18n';

/** The types whose marks can be clicked: the others have no category (a KPI, a progress bar, a gauge). */
const WITH_MARKS: readonly ChartType[] = ['line', 'bar', 'area', 'pie', 'table', 'hbar', 'combo', 'funnel', 'pivot', 'waterfall', 'map', 'sankey'];

export function hasMarks(type: ChartType): boolean {
  return WITH_MARKS.includes(type);
}

/** Whether clicks are on: absent means "auto". */
export function clickAllowed(visual: VisualConfig): boolean {
  return visual.click !== 'off';
}

/** The setting after the switch: on is the absent default, so a card never saved with it stays as it was. */
export function withClick(visual: VisualConfig, allowed: boolean): VisualConfig {
  const next = { ...visual };
  delete next.click;
  return allowed ? next : { ...next, click: 'off' };
}

/** What one sentence under the axes says about the category column and the dashboard's filters. */
export interface ClickLine {
  key: MessageKey;
  values: Record<string, string>;
}

/**
 * The connection line (DESIGN.md, card editor): which dashboard filter a click
 * on the category column sets, or that none has its name. A card with no
 * category column yet says nothing about it.
 */
export function connectionLine(column: string | null, filters: readonly DashboardFilter[]): ClickLine | null {
  if (column === null) {
    return null;
  }
  const filter = filters.find((one) => one.name === column);
  return filter === undefined
    ? { key: 'editor.click_no_filter', values: { column } }
    : { key: 'editor.click_filters', values: { column, filter: filter.label } };
}

/**
 * Whether the rows query's last preview holds the column the click is by;
 * null when there is nothing to say yet (no run, or no category column).
 */
export function rowsColumnCheck(result: QueryResult | null, column: string | null): boolean | null {
  return result === null || column === null ? null : result.columns.includes(column);
}
