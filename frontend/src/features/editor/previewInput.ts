import type { ChartType, DashboardFilter, FilterValues, PreviewSource, PreviewSqlBody, QueryResult, VisualConfig } from '../../api/types';
import { isDateText } from '../builder/validateText';
import { isNumericColumn, resolveAxes } from '../dashboards/charts/axes';
import { filtersToSend } from '../dashboards/filters';
import { periodCalendar } from './periodEditor';
import { pivotSettings } from './pivotSettings';
import { withPlot } from './plotSettings';
import type { WidgetForm } from './widgetInput';

export function usesBuilderSummary(visual: VisualConfig): boolean {
  return !!(visual.pivot_levels || visual.period);
}

type PreviewForm = Pick<WidgetForm, 'builder' | 'chart_type' | 'project_id' | 'visual_config'>;

/** Undefined keeps the usual preview. Null blocks a summary that preview-sql cannot run. */
export function analysisPreview(form: PreviewForm, filters: readonly DashboardFilter[], values: FilterValues) {
  const { builder, chart_type, visual_config: visual } = form;
  if (visual.period) return null;
  if (!visual.pivot_levels) return undefined;
  if (!builder || chart_type !== 'pivot' || !pivotSettings(builder, visual)?.matches) return null;
  const source = { builder, pivot_visual: visual };
  // All measures and totals arrive together. Presentation changes need no new query.
  const scheduleKey = 'pivot:' + JSON.stringify([form.project_id, builder, visual.pivot_levels]);
  const key = scheduleKey + JSON.stringify([filtersToSend(filters), trialValues(filters, values)]);
  return { key, scheduleKey, source };
}

export type AnalysisPreview = ReturnType<typeof analysisPreview>;

/** The scheduler records a pivot's identity in place of the SQL the server alone generates. */
export function previewMatches(analysis: AnalysisPreview, ranSql: string | null): boolean {
  if (analysis === undefined) return !ranSql?.startsWith('pivot:');
  return analysis !== null && analysis.key === ranSql;
}

/** Only a saved card can return the server's period bounds. Title and size do not affect the request. */
export function savedPeriodKey(path: string | null, saved: PreviewForm, form: PreviewForm, values: FilterValues): string | null {
  const { period } = form.visual_config;
  if (!period || !path?.startsWith('/widgets/') || form.chart_type !== 'kpi' || form.visual_config.kpi_mode !== 'series') return null;
  if (!values[period.from]?.length || !values[period.to]?.length) return null;
  const definition = (item: PreviewForm) => JSON.stringify([item.project_id, item.chart_type, item.builder, item.visual_config]);
  if (definition(form) !== definition(saved)) return null;
  return JSON.stringify([path, values]);
}

/** A matching response can reveal an overlap that was unknowable while the bounds were relative. */
export function periodRunState(visual: VisualConfig, values: FilterValues, result: QueryResult) {
  const period = visual.period;
  const options = result.period;
  const hidden = { show: false, issue: null };
  if (!period || !options || result.truncated || !options.coverage || options.timeZone !== period.time_zone) return hidden;
  if (result.columns.length !== 2 || result.columns[0] !== visual.x || result.columns[1] !== visual.y[0] ||
      result.rows.some(row => row.length !== 2)) return hidden;
  if (options.comparison !== period.comparison || options.customStart !== period.custom_start ||
      options.coverage.start !== period.coverage_start || !isDateText(options.coverage.endExclusive) ||
      Date.parse(options.coverage.endExclusive) - Date.parse(period.coverage_end) !== 86_400_000) return hidden;
  const { issue, note } = periodCalendar(period, values, result);
  return { show: !issue && note !== 'timeEditor.onRun', issue: issue ?? null };
}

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
  if (result === null || usesBuilderSummary(visual)) {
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
 * A split or a stack names what it stands on, so both axes are then saved.
 */
export function keepSaved(saved: VisualConfig, shown: VisualConfig, next: VisualConfig): VisualConfig {
  if (usesBuilderSummary(saved) || usesBuilderSummary(next) || next.col_col !== undefined || next.stack !== undefined) return next;
  return {
    ...next,
    x: next.x === shown.x ? saved.x : next.x,
    y: sameColumns(next.y, shown.y) ? saved.y : next.y,
  };
}

/** The axes back to automatic: empty x and no value columns, and nothing that stands on them. The other settings stay. */
export function clearAxes(visual: VisualConfig): VisualConfig {
  return withPlot({ ...visual, x: null, y: [] }, { col_col: undefined, stack: undefined });
}
