import type { ChartType } from '../../api/types';
import type { MessageKey } from '../../i18n';

export const CHART_TYPES: readonly ChartType[] = ['kpi', 'line', 'bar', 'area', 'pie', 'table'];

export const CHART_TYPE_LABEL: Record<ChartType, MessageKey> = {
  kpi: 'widgets.type_kpi',
  line: 'widgets.type_line',
  bar: 'widgets.type_bar',
  area: 'widgets.type_area',
  pie: 'widgets.type_pie',
  table: 'widgets.type_table',
};
