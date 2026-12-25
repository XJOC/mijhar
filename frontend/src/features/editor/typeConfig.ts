import type { Better, BoardLink, ChartType, GaugeRange, KpiMode, QueryResult, VisualConfig } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { toNumber } from '../dashboards/charts/format';
import { readRange } from '../dashboards/charts/gauge';
import { problemMessage, type ChartProblem } from '../dashboards/charts/problem';
import { linkFilterName, markColumn } from './boardLinkDraft';
import type { EditorStatus } from './editorStatus';
import { toggleY, usesBuilderSummary } from './previewInput';
import { plotProblem, plotSettings } from './plotSettings';
import { rareType, validAxes } from './rareAxes';
import { hasMarks } from './rowsSource';

// Horizontal bars and a combo take up to five value columns, the chart palette's slots.
export const MAX_SERIES = 5;

// The store limits the explicit pairs in addition to the filter receiving the mark.
const MAX_LINK_FILTERS = 24;

/** A gauge starts on a 0 to 100 range with its boundaries at 60 and 80. */
export const DEFAULT_RANGE: GaugeRange = { min: '0', max: '100', cuts: ['60', '80'] };

function present<T>(value: T | null | undefined): value is T {
  return value !== undefined && value !== null;
}

/**
 * What a card of `type` sends as its `visual_config`: the columns, and only
 * the settings that type reads. The server refuses a setting on a type that
 * does not take it, and a card saved before these settings has none, so it
 * is sent as it was read.
 */
export function visualFor(type: ChartType, visual: VisualConfig): VisualConfig {
  const out: VisualConfig = { x: visual.x, y: visual.y, money: visual.money };
  if (visual.table_columns?.length) out.table_columns = visual.table_columns;
  const better = type === 'kpi' || type === 'progress' || type === 'gauge' || type === 'waterfall';
  if (type === 'kpi' && present(visual.kpi_mode)) {
    out.kpi_mode = visual.kpi_mode;
    if (visual.kpi_mode === 'series' && visual.period) out.period = visual.period;
  }
  if (better && present(visual.better)) {
    out.better = visual.better;
  }
  if (type === 'progress' && present(visual.goal)) {
    out.goal = visual.goal;
  }
  Object.assign(out, plotSettings(type, visual));
  if (type === 'gauge' && present(visual.range)) {
    out.range = visual.range;
  }
  if (type === 'combo' && present(visual.lines)) {
    out.lines = visual.lines;
  }
  if (type === 'combo' && present(visual.second_axis)) {
    out.second_axis = visual.second_axis;
  }
  if (type === 'pivot') {
    if (visual.pivot_levels) out.pivot_levels = visual.pivot_levels;
    if (present(visual.col_col)) out.col_col = visual.col_col;
    if (present(visual.totals)) out.totals = visual.totals;
  }
  if (type === 'sankey' && present(visual.target)) out.target = visual.target;
  if (type === 'waterfall') {
    if (present(visual.first_is_total)) out.first_is_total = visual.first_is_total;
    if (present(visual.end_total)) out.end_total = visual.end_total;
  }
  if (usesBuilderSummary(out)) {
    out.click = 'off';
  } else {
    if (present(visual.click)) out.click = visual.click;
    if (hasMarks(type) && visual.board_link) out.board_link = visual.board_link;
  }
  return out;
}

function validDestination(link: BoardLink): boolean {
  if (!Number.isSafeInteger(link.dashboard_id) || link.dashboard_id <= 0 ||
      !linkFilterName(link.target) || link.filters.length > MAX_LINK_FILTERS) return false;
  const sources = new Set<string>();
  const targets = new Set([link.target]);
  for (const { source, target } of link.filters) {
    if (!linkFilterName(source) || !linkFilterName(target) || sources.has(source) || targets.has(target)) return false;
    sources.add(source);
    targets.add(target);
  }
  return true;
}

/** Switching clicks off hides the controls, but the saved mapping must still be valid. */
export function linkIssue(visual: VisualConfig, type: ChartType, result: QueryResult | null = null): MessageKey | null {
  const link = visual.board_link;
  if (!link) return null;
  const hidden = type === 'table' && visual.table_columns?.some(column => column.name === link.column && column.hidden);
  if (!hasMarks(type) || usesBuilderSummary(visual) || hidden || !validDestination(link) ||
      markColumn(visual.x, result, visual.y) !== link.column) {
    return 'linkDraft.review';
  }
  return null;
}

/** The value columns a type takes: one for most, up to five for series, all for the rest. */
function limitY(type: ChartType, y: string[]): string[] {
  switch (type) {
    case 'pie':
    case 'progress':
    case 'gauge':
    case 'waterfall':
    case 'sankey':
    case 'pivot':
    case 'map':
    case 'funnel':
      return y.slice(0, 1);
    case 'hbar':
    case 'combo':
      return y.slice(0, MAX_SERIES);
    default:
      return y;
  }
}

/** The lines of a combo after its value columns changed: each keeps its kind, a new one is a line, and the first column is a bar. */
function syncLines(before: VisualConfig, y: readonly string[]): string[] {
  const lines = before.lines ?? [];
  return y.filter((column) => lines.includes(column) || (!before.y.includes(column) && y[0] !== column));
}

/**
 * A card that just took a new type: the columns the type can use, the
 * settings of the type it left dropped, and what the new type requires set to
 * something valid, so it starts drawing.
 */
export function visualOnType(type: ChartType, visual: VisualConfig): VisualConfig {
  const y = limitY(type, visual.y);
  const own = visualFor(type, { ...visual, y });
  const x = type === 'progress' || type === 'gauge' ? null : own.x;
  const next: VisualConfig = { ...own, x };
  if (type === 'gauge' && next.range === undefined) {
    next.range = DEFAULT_RANGE;
  }
  // One value reads no axes: a column left from a chart would hide the row's other numbers.
  if (type === 'kpi' && next.kpi_mode !== 'series') {
    return { ...next, x: null, y: [] };
  }
  if (type === 'combo') {
    next.lines = next.lines === undefined ? y.slice(1) : syncLines(visual, y);
  }
  return next;
}

/** The KPI reads one row, or a date and a value over a series. One value reads no axes. */
export function setKpiMode(visual: VisualConfig, mode: KpiMode): VisualConfig {
  if (mode === 'series') {
    return { ...visual, kpi_mode: 'series', y: visual.y.slice(0, 1) };
  }
  const single: VisualConfig = { x: null, y: [], money: visual.money };
  if (visual.table_columns?.length) single.table_columns = visual.table_columns;
  if (present(visual.better)) {
    single.better = visual.better;
  }
  if (present(visual.click)) {
    single.click = visual.click;
  }
  return single;
}

export function setBetter(visual: VisualConfig, better: Better): VisualConfig {
  return { ...visual, better };
}

/** Value columns for bars, series or a combo: at most five, and a combo's new column is a line. */
export function toggleSeries(type: ChartType, options: readonly string[], visual: VisualConfig, column: string, on: boolean): VisualConfig {
  const limited = type === 'hbar' || type === 'combo';
  if (limited && on && !visual.y.includes(column) && visual.y.length >= MAX_SERIES) {
    return visual;
  }
  const next = toggleY(options, visual, column, on);
  return type === 'combo' ? { ...next, lines: syncLines(visual, next.y) } : next;
}

/** One value column of a combo is drawn as bars or as a line; the lines keep the order of `y`. */
export function setLineKind(visual: VisualConfig, column: string, kind: 'bar' | 'line'): VisualConfig {
  const lines = visual.y.filter((one) => (one === column ? kind === 'line' : (visual.lines ?? []).includes(one)));
  return { ...visual, lines };
}

function goalProblem(visual: VisualConfig): ChartProblem | null {
  const goal = visual.goal ?? null;
  if (goal === null) {
    return { kind: 'progress_goal' };
  }
  if ('column' in goal) {
    return goal.column.trim() === '' ? { kind: 'progress_goal' } : null;
  }
  const value = toNumber(goal.value);
  return value === null || value <= 0 ? { kind: 'progress_goal' } : null;
}

function linesProblem(visual: VisualConfig): ChartProblem | null {
  const lines = visual.lines ?? [];
  const inY = lines.every((column) => visual.y.includes(column));
  return lines.length === 0 || !inY || lines.length >= visual.y.length ? { kind: 'combo_kinds' } : null;
}

/**
 * What the server would refuse in a card's settings, found before saving: no
 * result is needed. The card shows the same sentence in its place, and the
 * editor says it where the save button is.
 */
export function configProblem(type: ChartType, visual: VisualConfig): ChartProblem | null {
  if (rareType(type) && !validAxes(type, visual)) return { kind: 'rare_axes' };
  switch (type) {
    case 'progress':
      return goalProblem(visual);
    case 'gauge':
      return readRange(visual.range) === null ? { kind: 'gauge_range' } : null;
    case 'combo':
      return linesProblem(visual) ?? plotProblem(type, visual);
    default:
      return plotProblem(type, visual);
  }
}

/**
 * Saving is held while the type's settings are ones the server would refuse,
 * and the note beside the button says which, as it does for a blank title.
 */
export function holdSave(status: EditorStatus, problem: ChartProblem | null): EditorStatus {
  return holdForIssue(status, problem === null ? null : problemMessage(problem));
}

export function holdForIssue(status: EditorStatus, issue: MessageKey | null): EditorStatus {
  if (issue === null || status.saveDisabled) {
    return status;
  }
  return { ...status, primary: status.primary === 'save' ? null : status.primary, saveDisabled: true, note: issue, noteWarn: true };
}
