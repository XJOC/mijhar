import type { MessageKey } from '../../../i18n';

/** Why a result cannot be drawn. Shown as a message, never thrown. */
export type ChartProblem =
  | { kind: 'empty' }
  | { kind: 'no_axis' }
  | { kind: 'missing_column'; column: string }
  | { kind: 'pie_multiple_values' }
  | { kind: 'kpi_columns' };

export function problemMessage(problem: ChartProblem): MessageKey {
  switch (problem.kind) {
    case 'empty':
      return 'result.empty';
    case 'no_axis':
      return 'chart.no_axis';
    case 'missing_column':
      return 'chart.missing_column';
    case 'pie_multiple_values':
      return 'chart.pie_multiple_values';
    case 'kpi_columns':
      return 'kpi.columns';
  }
}
