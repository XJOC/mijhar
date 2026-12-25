import type { Cell } from '../../../api/types';
import type { Series } from './chartData';
import { writtenDate } from './dates';
import { formatCell, formatFixed, readPlaces } from './format';
import { decimalText, pivotValue, roundDecimal } from './pivotTotals';

/** The series' value at a row as the card writes it, or null for a gap. */
export function figureText(series: Series | undefined, index: number): string | null {
  const value = series?.values[index] ?? null;
  return value === null ? null : formatFixed(value, series?.decimals ?? null);
}

/** A cell as a figure is read: without an average's long tail, and a date in words. The exact one goes in its title. */
export function formatFigure(cell: Cell): string {
  const date = typeof cell === 'string' ? writtenDate(cell) : null;
  if (date !== null) {
    return date;
  }
  const amount = typeof cell === 'string' ? pivotValue(cell) : undefined;
  const places = readPlaces(Math.abs(Number(cell)));
  return formatCell(amount === undefined || amount.scale <= places ? cell : decimalText(roundDecimal(amount, places)));
}
