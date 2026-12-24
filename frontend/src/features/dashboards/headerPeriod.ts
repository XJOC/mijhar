import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { resolveAxes } from './charts/axes';
import { axisLabels } from './charts/chartData';
import { omittedYear } from './charts/format';
import { computeKpiSeries } from './charts/kpiSeries';

// What these draw against dates names days and months without their year when it is one for all.
const OVER_TIME: readonly ChartType[] = ['line', 'area', 'bar', 'combo', 'hbar', 'pie', 'waterfall'];

/**
 * What a card's header adds after its title, in muted text: the period of a KPI series' last point ("ديسمبر 2026"),
 * or the year of a chart whose dates all share one, which its own labels leave out. Null for anything else.
 */
export function headerPeriod(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): string | null {
  if (result === undefined) {
    return null;
  }
  if (type === 'kpi' && visual.kpi_mode === 'series') {
    const computed = computeKpiSeries(result, visual);
    if (!computed.ok) {
      return null;
    }
    const { points, last } = computed.series;
    const year = omittedYear(points.map((point) => point.label));
    return year === null ? last.shown : `${last.shown} ${year}`;
  }
  const x = OVER_TIME.includes(type) ? resolveAxes(result, type, visual).x : null;
  return x === null || !result.columns.includes(x) ? null : omittedYear(axisLabels(result, x));
}
