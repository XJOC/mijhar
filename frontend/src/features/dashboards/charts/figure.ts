import type { Series } from './chartData';
import { formatFixed } from './format';

/** The series' value at a row as the card writes it, or null for a gap. */
export function figureText(series: Series | undefined, index: number): string | null {
  const value = series?.values[index] ?? null;
  return value === null ? null : formatFixed(value, series?.decimals ?? null);
}
