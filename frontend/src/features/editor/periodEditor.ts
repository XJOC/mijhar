import type { BuilderDef, ColumnRef } from '../../api/builder';
import type { DashboardFilter, FilterValues, PeriodComparison, PeriodConfig, QueryResult, Schema, VisualConfig } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { columnKind } from '../builder/columnKind';
import { OPS_BY_KIND } from '../builder/conditionModel';
import { sameRef } from '../builder/refs';
import { validateBuilderDef } from '../builder/validate';
import { isDateText, isNumberText, textLength } from '../builder/validateText';
import { computeKpiPeriods } from '../dashboards/charts/kpiPeriods';
import { findPeriod, type PeriodPair } from '../dashboards/period';
import { parseDateValue } from '../mail/relativeDates';

export type PeriodSource = {
  builder: BuilderDef;
  schema: Schema | undefined;
  filters: readonly DashboardFilter[];
  values: FilterValues;
};

type Binding = { pair: PeriodPair; day: string; sum: string };

function validName(name: string) {
  return name.length > 0 && textLength(name) <= 64 && name === name.trim() && !/\p{Cc}/u.test(name);
}

function boardPeriod(filters: readonly DashboardFilter[]) {
  const pair = findPeriod(filters);
  if (!pair || filters.filter(f => f.range_to !== undefined).length !== 1) return null;
  for (const half of [pair.from, pair.to]) {
    if (half.multiple || half.allowed_values.length || half.values_query || !validName(half.name) ||
        half.name === 'tab' || half.name === 'card' ||
        filters.filter(f => f.name === half.name).length !== 1) return null;
  }
  return pair;
}

// The builder groups timestamps with dates and YEAR with numbers. Neither is valid here.
function kind(source: PeriodSource, ref: ColumnRef) {
  if (!('table' in ref) || ref.table !== source.builder.table) return null;
  const table = source.schema?.tables.find(item => item.name === ref.table);
  const type = table?.columns.find(field => field.name === ref.name)?.type.toLowerCase();
  if (!type || type === 'year') return null;
  const group = columnKind(type);
  if (group === 'date' && type !== 'date') return null;
  return group;
}

function conditionsFit(source: PeriodSource, day: ColumnRef, pair: PeriodPair): boolean {
  let paired = false;
  for (const condition of source.builder.conditions) {
    if (condition.op === 'filter_range') {
      if (paired || !sameRef(condition.column, day) || condition.from !== pair.from.name || condition.to !== pair.to.name) return false;
      paired = true;
      continue;
    }
    const group = kind(source, condition.column);
    if (group !== 'text' && group !== 'number') return false;
    if (condition.op === 'filter') {
      if (condition.filter.trim() !== condition.filter || condition.filter.endsWith('}') ||
          !source.filters.some(f => f.name === condition.filter && f.kind !== 'date')) return false;
    } else if (condition.op !== 'null' && condition.op !== 'not_null' && !OPS_BY_KIND[group].includes(condition.op)) {
      return false;
    }
    if (condition.op === 'between' && !condition.values.every(isNumberText)) return false;
  }
  return true;
}

/** Only a direct daily sum can replace the last-two-points comparison. Never retarget a saved period. */
export function periodBinding(visual: VisualConfig, source: PeriodSource): Binding | MessageKey {
  const pair = boardPeriod(source.filters);
  if (!pair) return 'timeEditor.needPair';
  const def = source.builder;
  const [day] = def.breakdowns;
  const [sum] = def.measures;
  if (!source.schema) return 'timeEditor.noSchema';
  if (def.source || def.joins.length || def.computed.length || def.running || def.bin_width !== undefined ||
      def.sort.length || def.limit !== null || def.breakdowns.length !== 1 || day?.bucket !== 'day' ||
      def.measures.length !== 1 || sum?.fn !== 'sum' || kind(source, day.column) !== 'date' ||
      kind(source, sum.column) !== 'number' || validateBuilderDef(def).length) return 'timeEditor.needDaily';
  if (!validName(day.as) || !validName(sum.as) || day.as.toLowerCase() === sum.as.toLowerCase()) return 'timeEditor.names';
  if (!conditionsFit(source, day.column, pair)) return 'timeEditor.conditions';
  const { period } = visual;
  if (visual.kpi_mode !== 'series' || visual.board_link || visual.pivot_levels ||
      (period && (visual.click !== 'off' || visual.x !== day.as || visual.y.length !== 1 || visual.y[0] !== sum.as ||
       visual.money.some(name => name !== sum.as) || period.from !== pair.from.name || period.to !== pair.to.name))) return 'timeEditor.changed';
  return { pair, day: day.as, sum: sum.as };
}

export function withPeriod(visual: VisualConfig, binding: Binding | null): VisualConfig {
  if (!binding) {
    const next = { ...visual };
    delete next.period;
    return next;
  }
  const { pair, day, sum } = binding;
  return {
    ...visual, x: day, y: [sum], money: visual.money.filter(name => name === sum), click: 'off',
    period: {
      from: pair.from.name, to: pair.to.name, time_zone: 'UTC', comparison: 'previous',
      coverage_start: '', coverage_end: '',
    },
  };
}

export function changeComparison(period: PeriodConfig, comparison: PeriodComparison): PeriodConfig {
  const next = { ...period, comparison };
  if (comparison !== 'custom') delete next.custom_start;
  return next;
}

const DAY = 86_400_000;

function nextDay(date: string): string {
  return new Date(Date.parse(date) + DAY).toISOString().slice(0, 10);
}

function configIssue(period: PeriodConfig): MessageKey | undefined {
  const { coverage_start: start, coverage_end: end, comparison, custom_start: custom, time_zone: zone } = period;
  if (zone !== 'UTC' && zone !== 'Asia/Riyadh') return 'timeEditor.zoneRequired';
  if (!isDateText(start)) return 'timeEditor.startRequired';
  if (!isDateText(end) || end === '9999-12-31') return 'timeEditor.endRequired';
  if (end < start) return 'timeEditor.order';
  if (comparison === 'custom') {
    if (!custom || !isDateText(custom)) return 'timeEditor.customRequired';
    if (custom < start || custom > end) return 'timeEditor.customOutside';
  } else if (custom !== undefined || (comparison !== 'previous' && comparison !== 'year')) {
    return 'timeEditor.basisRequired';
  }
}

type Calendar = {
  issue?: MessageKey;
  note?: MessageKey;
  latest?: string;
  last?: string;
};

/** Trial dates never become saved coverage. Only the server can close a day or resolve a relative date. */
export function periodCalendar(period: PeriodConfig, values: FilterValues, result: QueryResult | null): Calendar {
  const issue = configIssue(period);
  if (issue && issue !== 'timeEditor.customRequired' && issue !== 'timeEditor.customOutside') return { issue };
  const from = values[period.from] ?? [];
  const to = values[period.to] ?? [];
  const first = parseDateValue(from);
  const last = parseDateValue(to);
  const start = first.kind === 'fixed' ? first.date : undefined;
  const end = last.kind === 'fixed' ? last.date : undefined;
  if (from.length > 1 || to.length > 1 || (first.kind === 'none') !== (last.kind === 'none') ||
      (start && !isDateText(start)) || (end && (!isDateText(end) || end === '9999-12-31')) ||
      (start && end && (start > end || Date.parse(end) - Date.parse(start) >= 800 * DAY))) {
    return { issue: 'timeEditor.invalidRange' };
  }
  const options = result?.truncated ? undefined : result?.period;
  if (first.kind === 'none' || !options || options.timeZone !== period.time_zone ||
      (start && options.start !== start) || (end && options.endExclusive !== nextDay(end))) {
    if (issue) return { issue };
    if (start && period.custom_start && period.custom_start >= start) return { issue: 'timeEditor.overlap' };
    if (start && (start < period.coverage_start || start > period.coverage_end)) return { issue: 'timeEditor.outside' };
    return { note: 'timeEditor.onRun' };
  }

  // Empty points give the same calendar bounds without reusing any values from a previous comparison.
  const selected = {
    ...options, coverage: { start: period.coverage_start, endExclusive: nextDay(period.coverage_end) },
    comparison: period.comparison, customStart: period.custom_start,
  };
  let latest: string | undefined;
  if (period.comparison === 'custom') {
    const adjacent = computeKpiPeriods([], { ...selected, comparison: 'previous', customStart: undefined });
    if ('baseRange' in adjacent) latest = adjacent.baseRange.start;
    if (issue) return { issue, latest };
  }
  const matched = computeKpiPeriods([], selected);
  if (matched.status === 'invalid_time') return { issue: 'timeEditor.zoneRequired' };
  if (matched.status === 'invalid_period') return { issue: 'timeEditor.invalidRange' };
  if (matched.status === 'out_of_coverage') return { issue: 'timeEditor.outside' };
  if (matched.status === 'waiting') return { note: 'timeEditor.waiting' };
  if (matched.status === 'no_match') return { note: 'timeEditor.noMatch' };
  if (period.comparison !== 'custom') return {};
  if (matched.status === 'overlap') return { issue: 'timeEditor.overlap', latest };
  if ('baseRange' in matched) return { last: matched.baseRange.last, latest };
  return { issue: 'timeEditor.invalidRange' };
}

export function periodIssue(visual: VisualConfig, source: PeriodSource | undefined, result: QueryResult | null): MessageKey | null {
  if (!visual.period) return null;
  if (!source) return 'timeEditor.unavailable';
  const binding = periodBinding(visual, source);
  if (typeof binding === 'string') return binding;
  return periodCalendar(visual.period, source.values, result).issue ?? null;
}
