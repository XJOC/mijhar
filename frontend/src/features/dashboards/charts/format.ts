import type { Cell } from '../../../api/types';
import { t } from '../../../i18n';

// Latin digits with "," grouping, as the plan writes counts ("5,000"). The
// Arabic locales with Latin digits wrap signs in direction marks; elements
// that show a number set dir="ltr" instead.
export const NUMBER_LOCALE = 'en-US';

// How MySQL prints a DECIMAL or a large integer: no exponent, and no leading
// zero, so a code such as "0501234567" stays text.
const DECIMAL_TEXT = /^([+-]?)(0|[1-9]\d*)(\.\d+)?$/;
const THOUSANDS = /\B(?=(\d{3})+$)/g;
// U+2212: the minus sign of typesetting, as wide as the plus and the digits.
const MINUS = '\u2212';

const numberFormat = new Intl.NumberFormat(NUMBER_LOCALE);
const percentFormat = new Intl.NumberFormat(NUMBER_LOCALE, {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

/**
 * Text the server sent for a number: every DECIMAL, and integers past 2^53.
 * Charts, the KPI and the table all decide "is this a number" here.
 */
export function isDecimalText(text: string): text is `${number}` {
  return DECIMAL_TEXT.test(text);
}

/** A number, or a number sent as text. */
export function isNumericCell(cell: Cell): boolean {
  return typeof cell === 'number' || (typeof cell === 'string' && isDecimalText(cell));
}

/**
 * The cell as a number to draw, or null when it is not one. Numeric text
 * loses digits past double precision here, which no chart could show anyway.
 */
export function toNumber(cell: Cell): number | null {
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? cell : null;
  }
  if (typeof cell === 'string' && isDecimalText(cell)) {
    const value = Number(cell);
    return Number.isFinite(value) ? value : null;
  }
  return null;
}

/**
 * Groups digits and writes a true minus sign. Numeric text keeps every digit
 * it came with, trailing zeros included ("47.10"), so it is never rounded.
 */
export function formatNumber(value: number | `${number}`): string {
  if (typeof value === 'number') {
    return numberFormat.format(value).replace('-', MINUS);
  }
  const match = DECIMAL_TEXT.exec(value);
  if (match === null) {
    return value;
  }
  const [, sign = '', whole = '', fraction = ''] = match;
  return `${sign === '-' ? MINUS : sign}${whole.replace(THOUSANDS, ',')}${fraction}`;
}

/**
 * Identifier columns read as stored: `id` and names ending in `_id`. The
 * explorer adds its primary and foreign keys from the schema.
 */
export function isIdColumn(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === 'id' || lower.endsWith('_id');
}

/** A ratio such as 0.125 as "+12.5%", and a drop with a true minus sign ("−2.3%"). */
export function formatPercent(ratio: number): string {
  return percentFormat.format(ratio).replace('-', MINUS);
}

const compactFormat = new Intl.NumberFormat(NUMBER_LOCALE, { maximumFractionDigits: 1 });

/**
 * A chart axis value in Arabic units, as DESIGN.md writes them ("45 ألف"),
 * so a tick label stays short beside the plot.
 */
export function formatAxisValue(value: number): string {
  const size = Math.abs(value);
  if (size >= 1e9) {
    return `${compactFormat.format(value / 1e9)} ${t('unit.billion')}`;
  }
  if (size >= 1e6) {
    return `${compactFormat.format(value / 1e6)} ${t('unit.million')}`;
  }
  if (size >= 1e3) {
    return `${compactFormat.format(value / 1e3)} ${t('unit.thousand')}`;
  }
  return compactFormat.format(value);
}

/**
 * A cell as a person reads it: numbers grouped, text as sent, NULL marked.
 * Every screen shows numbers through here; `raw` keeps an identifier as stored.
 */
export function formatCell(cell: Cell, raw = false): string {
  if (cell === null) {
    return t('value.null');
  }
  if (raw) {
    return String(cell);
  }
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? formatNumber(cell) : String(cell);
  }
  if (typeof cell === 'string' && isDecimalText(cell)) {
    return formatNumber(cell);
  }
  return String(cell);
}
