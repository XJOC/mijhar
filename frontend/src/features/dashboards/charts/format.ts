import type { Cell } from '../../../api/types';
import { DATE_LOCALE, NUMBER_LOCALE, t } from '../../../i18n';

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
  return `${sign === '-' ? MINUS : sign}${whole.replace(THOUSANDS, GROUP)}${fraction}`;
}

// The server sends DATETIME and TIMESTAMP as ISO 8601 without a zone, with a
// fraction only when it is not zero (bi-engine, mysql/types.rs).
const ISO_DATE_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/;

/**
 * A date-time as MySQL prints it ("2026-12-06 17:58:12"), as DESIGN.md
 * (Data table) asks. Any other text, a DATE included, is kept. CSV keeps the
 * value as sent.
 */
export function formatDateTime(text: string): string {
  return text.replace(ISO_DATE_TIME, '$1 $2');
}

/** Whether a cell is a DATETIME or TIMESTAMP as the server sends it. */
export function isDateTimeCell(cell: Cell): boolean {
  return typeof cell === 'string' && ISO_DATE_TIME.test(cell);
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

// "رقم" at the start of a column's name, as in "رقم الطلب": a word to recognize, never one to show.
const ARABIC_ID = /^\u0631\u0642\u0645(\s|$)/;

/**
 * Identifier columns read as stored: `id`, names ending in `_id`, and an Arabic
 * name of a number that names something. The explorer adds its primary and
 * foreign keys from the schema.
 */
export function isIdColumn(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower === 'id' || lower.endsWith('_id') || ARABIC_ID.test(lower);
}

/** A ratio as an unsigned percentage with one decimal ("86.2%"): the share of a goal or of a funnel's first step. */
export function formatShare(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

const changeFormat = new Intl.NumberFormat(NUMBER_LOCALE, { style: 'percent', maximumFractionDigits: 1 });

/** The size of a change without its sign ("2.3%"), where words beside it say which way it went. */
export function formatChange(ratio: number): string {
  return changeFormat.format(Math.abs(ratio));
}

/** A ratio such as 0.125 as "+12.5%", and a drop with a true minus sign ("−2.3%"). */
export function formatPercent(ratio: number): string {
  return percentFormat.format(ratio).replace('-', MINUS);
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

// MySQL DATE, DATETIME and TIMESTAMP as text, or a month such as '2026-11'.
const DATE_PARTS = /^(\d{4})-(\d{2})(?:-(\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?)?)?$/;

// The date is built in UTC and written in UTC, so no local time zone can move the day.
const dayFormat = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayYearFormat = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'long', timeZone: 'UTC' });
const monthYearFormat = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' });

interface DateLabel {
  date: Date;
  year: number;
  /** false for a month-only value. */
  hasDay: boolean;
  /** "14:30", with seconds only when they are not zero; null for a date alone. */
  time: string | null;
}

function readDate(label: string): DateLabel | null {
  const match = DATE_PARTS.exec(label);
  if (match === null) {
    return null;
  }
  const [, year = '', month = '', day, clock, seconds] = match;
  const date = new Date(0);
  // setUTCFullYear, unlike Date.UTC, keeps years below 100 as written. Both
  // roll an impossible day (2026-02-30, 0000-00-00) into another one.
  date.setUTCFullYear(Number(year), Number(month) - 1, day === undefined ? 1 : Number(day));
  const real = date.getUTCMonth() === Number(month) - 1 && (day === undefined || date.getUTCDate() === Number(day));
  if (!real) {
    return null;
  }
  const time = clock === undefined ? null : seconds === undefined || seconds === '00' ? clock : `${clock}:${seconds}`;
  return { date, year: Number(year), hasDay: day !== undefined, time };
}

/** Dates that are all the first of a month are months, however the query wrote them. One alone may be a day. */
function areMonths(dates: readonly DateLabel[]): boolean {
  return dates.length > 1 && dates.every(({ date, time }) => date.getUTCDate() === 1 && time === null);
}

/** The same of a column's cells, NULLs aside. */
export function isMonthColumn(cells: readonly Cell[]): boolean {
  const dates: DateLabel[] = [];
  for (const cell of cells) {
    if (cell === null) continue;
    const date = typeof cell === 'string' ? readDate(cell) : null;
    if (date === null) return false;
    dates.push(date);
  }
  return areMonths(dates);
}

/**
 * Chart labels with each date written in Arabic, as DESIGN.md (Chart axes)
 * does: "6 نوفمبر" and "نوفمبر", the year only when the dates span more than
 * one (`omittedYear` is what the card's header adds), and a time kept after
 * its date. Months are written without a day; one month alone keeps its year.
 * Other labels stay as they are.
 */
export function formatDateLabels(labels: readonly string[]): string[] {
  const dates = labels.map(readDate);
  const known = dates.filter((date) => date !== null);
  const monthly = areMonths(known);
  const firstYear = dates.find((date) => date !== null)?.year;
  const spansYears = dates.some((date) => date !== null && date.year !== firstYear);
  const day = spansYears ? dayYearFormat : dayFormat;
  const month = monthly && !spansYears ? monthFormat : monthYearFormat;
  // Adjacent samples often share a UTC day. Keep just its label for this axis.
  let lastDay: number | undefined;
  let written = '';
  return labels.map((label, index) => {
    const parsed = dates[index];
    if (parsed === null || parsed === undefined) {
      return label;
    }
    if (monthly || !parsed.hasDay) {
      return month.format(parsed.date);
    }
    const stamp = parsed.date.getTime();
    if (stamp !== lastDay) {
      written = day.format(stamp);
      lastDay = stamp;
    }
    return parsed.time === null ? written : `${written} ${parsed.time}`;
  });
}

/** Whether `formatDateLabels` writes these dates with their day: a month or a year has none. */
export function writesDays(labels: readonly string[]): boolean {
  const dates = labels.map(readDate).filter((date) => date !== null);
  return dates.some((date) => date.hasDay) && !areMonths(dates);
}

/** The one year that every date among a chart's labels is of, which `formatDateLabels` leaves out; null when it writes the years itself. */
export function omittedYear(labels: readonly string[]): string | null {
  const dates = labels.filter((label) => DATE_PARTS.test(label));
  const year = dates[0]?.slice(0, 4);
  const oneMonth = dates.length === 1 && dates[0]?.length === 7;
  return year === undefined || oneMonth || dates.some((label) => !label.startsWith(year)) ? null : year;
}

/**
 * A stored date as a reader's table writes it: "20 ديسمبر 2026", with its time after it ("21:56", its seconds only
 * when they are not zero), or "ديسمبر 2026" in a column of months. Null for text that is not a date.
 */
export function writtenDate(text: string, month = false): string | null {
  const parsed = readDate(text);
  if (parsed === null) {
    return null;
  }
  const date = (parsed.hasDay && !month ? dayYearFormat : monthYearFormat).format(parsed.date);
  return parsed.time === null ? date : `${date} ${parsed.time}`;
}
