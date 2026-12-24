import type { KpiPeriodOptions } from '../features/dashboards/charts/kpiPeriods';

export type { KpiPeriodOptions };

export type BoardLinkFilter = { source: string; target: string };

/** The clicked column supplies the target value. Other filters are mapped explicitly. */
export type BoardLink = {
  dashboard_id: number;
  column: string;
  target: string;
  filters: BoardLinkFilter[];
};

export type PivotMeasure = { as: string; fn: 'count' | 'distinct' | 'sum' | 'avg' };

/** Children follow the row dimension in builder order. The default measure stays in y[0]. */
export type PivotLevels = {
  children: string[];
  measures: PivotMeasure[];
};

export type PeriodComparison = KpiPeriodOptions['comparison'];

/** The two filter names select a period within the source's inclusive coverage dates. */
export type PeriodConfig = {
  from: string;
  to: string;
  /** The server accepts UTC and Asia/Riyadh for civil DATE sources. */
  time_zone: string;
  coverage_start: string;
  coverage_end: string;
  comparison: PeriodComparison;
  custom_start?: string;
};
