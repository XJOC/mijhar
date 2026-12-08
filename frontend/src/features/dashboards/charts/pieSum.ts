import type { ChartData } from './chartData';

/**
 * The sum of the slices a pie draws (its first series, "أخرى" included), or
 * null when there is nothing to sum. A NULL slice is drawn with no size, so it
 * adds nothing. Computed with the chart data, not on every render.
 */
export function pieSum(data: ChartData): number | null {
  const series = data.series[0];
  if (series === undefined) {
    return null;
  }
  return series.values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}
