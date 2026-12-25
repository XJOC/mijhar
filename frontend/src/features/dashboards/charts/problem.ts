import type { MessageKey } from '../../../i18n';

/** Why a result cannot be drawn. Shown as a message, never thrown. */
export type ChartProblem =
  | { kind: 'rare_axes' }
  | { kind: 'empty' }
  | { kind: 'no_axis' }
  | { kind: 'no_value' }
  | { kind: 'missing_column'; column: string }
  | { kind: 'pie_multiple_values' }
  | { kind: 'pie_negative' }
  | { kind: 'kpi_series_columns' }
  | { kind: 'progress_goal' }
  | { kind: 'gauge_range' }
  | { kind: 'combo_kinds' }
  | { kind: 'funnel_first_zero' }
  | { kind: 'split_repeats' }
  | { kind: 'percent_negative' }
  | { kind: 'plot_goal' };

export function problemMessage(problem: ChartProblem): MessageKey {
  switch (problem.kind) {
    case 'rare_axes':
      return 'rare.axes';
    case 'empty':
      return 'result.empty';
    case 'no_axis':
      return 'chart.no_axis';
    case 'no_value':
      return 'chart.no_value';
    case 'missing_column':
      return 'chart.missing_column';
    case 'pie_multiple_values':
      return 'chart.pie_multiple_values';
    case 'pie_negative':
      return 'chart.pie_negative';
    case 'kpi_series_columns':
      return 'chart.kpi_series_columns';
    case 'progress_goal':
      return 'chart.progress_goal';
    case 'gauge_range':
      return 'chart.gauge_range';
    case 'combo_kinds':
      return 'chart.combo_kinds';
    case 'funnel_first_zero':
      return 'chart.funnel_first_zero';
    case 'split_repeats':
      return 'chart.split_repeats';
    case 'percent_negative':
      return 'chart.percent_negative';
    case 'plot_goal':
      return 'chart.plot_goal';
  }
}
