import type { Cell } from '../../../api/types';
import { NUMBER_LOCALE, t } from '../../../i18n';

// Latin digits with "," grouping, as the plan writes counts ("5,000"). The
// Arabic locales with Latin digits wrap signs in direction marks; elements
// that show a number set dir="ltr" instead. The locale follows the language.
export { NUMBER_LOCALE };

// How MySQL prints a DECIMAL or a large integer: no exponent, and no leading
// zero, so a code such as "0501234567" stays text.
const DECIMAL_TEXT = /^([+-]?)(0|[1-9]\d*)(\.\d+)?$/;
const THOUSANDS = /\B(?=(\d{3})+$)/g;

/** The group separator a locale writes between thousands ("," in en-US, "." in de). */
export function groupSeparator(locale: string): string {
  const group = new Intl.NumberFormat(locale).formatToParts(1_000_000).find((part) => part.type === 'group');
  return group?.value ?? ',';
}

const GROUP = groupSeparator(NUMBER_LOCALE);
/** The page's decimal sign: "." in Arabic and English, "," in German and French. */
export const POINT = new Intl.NumberFormat(NUMBER_LOCALE).formatToParts(0.5).find((part) => part.type === 'decimal')?.value ?? '.';
// U+2212: the minus sign of typesetting, as wide as the plus and the digits.
const MINUS = '\u2212';

const numberFormat = new Intl.NumberFormat(NUMBER_LOCALE);
const NUMBER_PLACES = numberFormat.resolvedOptions().maximumFractionDigits ?? 3;
const smallNumber = new Intl.NumberFormat(NUMBER_LOCALE, { maximumSignificantDigits: 3 });
const PERCENT = { style: 'percent', signDisplay: 'exceptZero' } as const;
const shareFormat = new Intl.NumberFormat(NUMBER_LOCALE, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percentFormat = new Intl.NumberFormat(NUMBER_LOCALE, { ...PERCENT, maximumFractionDigits: 1 });
const smallPercent = new Intl.NumberFormat(NUMBER_LOCALE, { ...PERCENT, maximumSignificantDigits: 1 });

// What doubles leave of a sum that comes to nothing, which is no figure.
const RESIDUE = 1e-9;

/** Whether so many digits after the point would write as zero a value that is not: `writeSmall` then writes it. */
function vanishes(value: number, places: number): boolean {
  return Math.abs(value) > RESIDUE && Number(value.toFixed(places)) === 0;
}

/** From its own first digit, however far after the point it starts ("0.0042"). */
function writeSmall(value: number): string {
  return smallNumber.format(value).replace('-', MINUS);
}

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
    return vanishes(value, NUMBER_PLACES) ? writeSmall(value) : numberFormat.format(value).replace('-', MINUS);
  }
  const match = DECIMAL_TEXT.exec(value);
  if (match === null) {
    return value;
  }
  const [, sign = '', whole = '', fraction = ''] = match;
  return `${sign === '-' ? MINUS : sign}${whole.replace(THOUSANDS, GROUP)}${fraction.replace('.', POINT)}`;
}

const fixedFormats = new Map<number, Intl.NumberFormat>();

/**
 * A number drawn from a DECIMAL column, with that column's digits after the
 * point ("44,906.00"), since the chart had to turn its text into a number.
 * A column of plain numbers (null) is grouped as it is, never rounded.
 */
export function formatFixed(value: number, decimals: number | null): string {
  if (decimals === null) {
    return formatNumber(value);
  }
  if (vanishes(value, decimals)) {
    return writeSmall(value);
  }
  let format = fixedFormats.get(decimals);
  if (format === undefined) {
    format = new Intl.NumberFormat(NUMBER_LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    fixedFormats.set(decimals, format);
  }
  return format.format(value).replace('-', MINUS);
}

/** Digits after the point in a DECIMAL sent as text; null for anything else. */
export function decimalPlaces(cell: Cell): number | null {
  const match = typeof cell === 'string' ? DECIMAL_TEXT.exec(cell) : null;
  if (match === null) {
    return null;
  }
  return match[3] === undefined ? 0 : match[3].length - 1;
}

// What is read of a fraction: two digits beside a whole number, and below one the first three that are not zero.
const PLACES = 2;
const SMALL_DIGITS = 3;
// A MySQL DECIMAL has no more.
const MOST_PLACES = 30;

/** How many digits after the point say something about a figure of this size. MySQL sends an average of money with six. */
export function readPlaces(size: number): number {
  return size >= 1 || size === 0 ? PLACES : Math.min(SMALL_DIGITS - 1 - Math.floor(Math.log10(size)), MOST_PLACES);
}

/**
 * The digits after the point a drawing writes a DECIMAL column with: those it came with, up to what is read of its
 * largest. Null when none of its cells is DECIMAL text.
 */
export function columnDecimals(cells: readonly Cell[]): number | null {
  const places = cells.map(decimalPlaces).filter((value) => value !== null);
  if (places.length === 0) {
    return null;
  }
  const largest = cells.reduce<number>((most, cell) => Math.max(most, Math.abs(toNumber(cell) ?? 0)), 0);
  return Math.min(Math.max(...places), readPlaces(largest));
}

// "رقم" at the start of a column's name, as in "رقم الطلب": a word to recognize, never one to show. One thing has a
// number; before many of them, as in "رقم المبيعات", the word says how much.
const ARABIC_ID = /^\u0631\u0642\u0645(\s+(?!\S*\u0627\u062a(\s|$))|$)/;

/**
 * Identifier columns read as stored: `id`, names ending in `_id`, and an Arabic
 * name of a number that names something, unless the card marks it as an amount.
 * The explorer adds its primary and foreign keys from the schema.
 */
export function isIdColumn(name: string, money: readonly string[] = []): boolean {
  const lower = name.trim().toLowerCase();
  return lower === 'id' || lower.endsWith('_id') || (ARABIC_ID.test(lower) && !money.includes(name));
}

/** A ratio such as 0.125 as "+12.5%", and a drop with a true minus sign ("−2.3%"). Under a tenth of a percent it keeps its first digit ("+0.03%"). */
export function formatPercent(ratio: number): string {
  return (vanishes(ratio * 100, 1) ? smallPercent : percentFormat).format(ratio).replace('-', MINUS);
}

/** The size of a change without its sign ("2.3%"), where words beside it say which way it went. */
export function formatChange(ratio: number): string {
  return formatPercent(Math.abs(ratio)).replace('+', '');
}

/** A ratio as an unsigned percentage with one decimal ("86.2%"): the share of a goal or of a funnel's first step. */
export function formatShare(ratio: number): string {
  return vanishes(ratio * 100, 1) ? formatChange(ratio) : shareFormat.format(ratio);
}

// Largest first; below 10,000 an axis keeps plain numbers (DESIGN.md, Chart axes).
const AXIS_UNITS = [
  { from: 1e9, size: 1e9, key: 'unit.billion' },
  { from: 1e6, size: 1e6, key: 'unit.million' },
  { from: 1e4, size: 1e3, key: 'unit.thousand' },
] as const;

/**
 * One label of a chart's value axis. The unit comes from the largest size
 * among all the axis's labels, so "1,000" never sits over "800" as "1 ألف".
 * Labels keep their digits in the unit ("0.25 مليون"), since each names a
 * gridline; zero needs no unit.
 */
export function formatAxisValue(value: number, axis: readonly number[]): string {
  const largest = axis.reduce((most, label) => Math.max(most, Math.abs(label)), 0);
  const unit = AXIS_UNITS.find((one) => largest >= one.from);
  if (unit === undefined || value === 0) {
    return formatNumber(value);
  }
  return `${formatNumber(value / unit.size)} ${t(unit.key)}`;
}

// A mark's value is written in a unit from here on: below it, its digits are as short.
const MARK_UNIT_FROM = 1e5;

/**
 * A value written on its own mark, in the unit of the largest beside it and with the three digits that matter
 * ("413 ألف", "1.26 مليون"). The exact figure is in the tooltip and the table.
 */
export function formatMark(value: number, largest: number): string {
  const unit = largest < MARK_UNIT_FROM ? undefined : AXIS_UNITS.find((one) => largest >= one.from);
  const size = unit?.size ?? 1;
  const digits = largest / size >= 100 ? 0 : largest / size >= 10 ? 1 : 2;
  // Too small to be seen in that unit, as a month that has only begun is beside the others: it takes its own.
  if (Math.abs(value) > RESIDUE && Number((value / size).toFixed(digits)) === 0) {
    return Math.abs(value) < 1 ? writeSmall(value) : formatMark(value, Math.abs(value));
  }
  const text = formatNumber(Number((value / size).toFixed(digits)));
  return unit === undefined || value === 0 ? text : `${text} ${t(unit.key)}`;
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
