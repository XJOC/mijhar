import type { ChartData } from './chartData';
import { formatShare } from './format';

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

/**
 * Each slice's share of the total as text with one decimal ("25.0%"), in the
 * order of the slices. Computed with the chart data, beside the total. A pie
 * with nothing to size gives zero shares.
 */
export function pieShares(data: ChartData): string[] {
  const values = data.series[0]?.values ?? [];
  const total = pieSum(data) ?? 0;
  return values.map((value) => formatShare(total > 0 ? (value ?? 0) / total : 0));
}
