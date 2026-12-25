import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { writtenUnit } from '../../components/currency';
import { t } from '../../i18n';
import { resolveAxes } from './charts/axes';
import { drawsBarList } from './charts/barLayout';
import { axisLabels, toChartData } from './charts/chartData';
import { omittedYear, writesDays, writtenDate } from './charts/dates';
import { computeKpiSeries } from './charts/kpiSeries';
import { namesSeries } from './charts/splitData';

// What these draw against dates names days and months without their year when it is one for all.
const OVER_TIME: readonly ChartType[] = ['line', 'area', 'bar', 'combo', 'hbar', 'pie', 'waterfall'];

/**
 * The unit the card's header says: amounts drawn with no sign of their own, which are upright columns, an
 * axis, several series, or a coloured table. A bar list and one line or area write the sign beside their figures.
 */
function headerUnit(type: ChartType, visual: VisualConfig, result: QueryResult): string | null {
  if (type === 'pivot' && visual.pivot_levels === undefined) {
    return visual.money.includes(visual.y[0] ?? '') ? writtenUnit() : null;
  }
  if (type !== 'line' && type !== 'area' && type !== 'bar') {
    return null;
  }
  const checked = toChartData(result, visual, type);
  if (!checked.ok) {
    return null;
  }
  const { data } = checked;
  const { series, stack } = data;
  if (stack === 'percent') {
    return null;
  }
  const money = series.length > 0 && series.every((one) => one.money);
  const carried = !namesSeries(data) && (type !== 'bar' || drawsBarList(type, visual, result));
  return money && !carried ? writtenUnit() : null;
}

/**
 * The period of a KPI series' last point ("ديسمبر 2026"), or the year of a chart whose dates all share one, which its
 * own labels leave out. Null for anything else.
 */
function periodOfResult(type: ChartType, visual: VisualConfig, result: QueryResult): string | null {
  if (type === 'kpi' && visual.kpi_mode === 'series') {
    const computed = computeKpiSeries(result, visual);
    if (!computed.ok) {
      return null;
    }
    const { points, last } = computed.series;
    const labels = points.map((point) => point.label);
    // Written whole and not added to the short form: "December 13, 2026" and "ديسمبر 2026" each have their own order.
    return omittedYear(labels) === null ? last.shown : (writtenDate(last.label, !writesDays(labels)) ?? last.shown);
  }
  // A pivot writes its dates on either side of the table, each once.
  const axes = type === 'pivot' ? [visual.x, visual.col_col ?? null] : [OVER_TIME.includes(type) ? resolveAxes(result, type, visual).x : null];
  const years = axes.map((x) => (x === null || !result.columns.includes(x) ? null : omittedYear([...new Set(axisLabels(result, x))])));
  return years.find((year) => year !== null) ?? null;
}

/** What a card's header adds after its title, in muted text: the period, then the unit ("2026، بالريال"). */
export function headerPeriod(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): string | null {
  if (result === undefined) {
    return null;
  }
  const period = periodOfResult(type, visual, result);
  const unit = headerUnit(type, visual, result);
  if (period === null || unit === null) {
    return period ?? unit;
  }
  return t('widget.period_unit').replace('{period}', period).replace('{unit}', unit);
}
