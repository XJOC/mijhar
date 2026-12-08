import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { computeKpiSeries } from './charts/kpiSeries';

/**
 * The period of a KPI series' last point as muted text for the header, written
 * as the chart axes write it. Null for anything that is not a series with a
 * result, so the header shows nothing.
 */
export function headerPeriod(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): string | null {
  if (type !== 'kpi' || visual.kpi_mode !== 'series' || result === undefined) {
    return null;
  }
  const computed = computeKpiSeries(result, visual);
  return computed.ok ? computed.series.last.shown : null;
}
