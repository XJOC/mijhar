import type { Cell } from '../../../api/types';
import { DATE_LOCALE } from '../../../i18n';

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

// MySQL DATE, DATETIME and TIMESTAMP as text, or a month such as '2026-11'.
const DATE_PARTS = /^(\d{4})-(\d{2})(?:-(\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?)?)?$/;

/** A date as MySQL sends it, whose text sorts as time does. */
export function isDate(label: string): boolean {
  return DATE_PARTS.test(label);
}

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

/** One month's days or weeks among a plot's points. */
export interface MonthSpan {
  name: string;
  /** The first and the last of its points. */
  first: number;
  last: number;
  /** A month at either end with less than half the points of the one beside it: the plot shows too little of it. */
  partial: boolean;
}

// Over fewer months than this the days themselves say more.
const MONTHS_FROM = 3;

/** The months that a plot's days or weeks run over; none when they are few, or when the labels are anything else. */
export function monthSpans(labels: readonly string[]): MonthSpan[] {
  if (!writesDays(labels)) {
    return [];
  }
  const format = omittedYear(labels) === null ? monthYearFormat : monthFormat;
  const spans: MonthSpan[] = [];
  for (const [index, label] of labels.entries()) {
    const date = readDate(label)?.date;
    if (date === undefined) {
      return [];
    }
    const name = format.format(date);
    const open = spans.at(-1);
    if (open?.name === name) {
      open.last = index;
    } else {
      spans.push({ name, first: index, last: index, partial: false });
    }
  }
  const points = ({ first, last }: MonthSpan) => last - first + 1;
  for (const [end, beside] of [[spans[0], spans[1]], [spans.at(-1), spans.at(-2)]] as const) {
    if (end !== undefined && beside !== undefined) {
      end.partial = points(end) * 2 < points(beside);
    }
  }
  // Points out of time's order come back to a month they have left.
  const ordered = new Set(spans.map(({ name }) => name)).size === spans.length;
  return ordered && spans.filter(({ partial }) => !partial).length >= MONTHS_FROM ? spans : [];
}
