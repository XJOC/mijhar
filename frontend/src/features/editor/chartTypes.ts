import type { ChartType } from '../../api/types';
import type { MessageKey } from '../../i18n';

/** The picker's order: grouped by what the figure reads (one value, time, categories and steps, then the rest). */
export const CHART_TYPES: readonly ChartType[] = ['kpi', 'progress', 'gauge', 'line', 'area', 'bar', 'hbar', 'combo', 'funnel', 'pie', 'table'];

export const CHART_TYPE_LABEL: Record<ChartType, MessageKey> = {
  kpi: 'widgets.type_kpi',
  progress: 'widgets.type_progress',
  gauge: 'widgets.type_gauge',
  line: 'widgets.type_line',
  area: 'widgets.type_area',
  bar: 'widgets.type_bar',
  hbar: 'widgets.type_hbar',
  combo: 'widgets.type_combo',
  funnel: 'widgets.type_funnel',
  pie: 'widgets.type_pie',
  table: 'widgets.type_table',
};
