import { DATE_LOCALE, plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { parseServerTime } from '../../mail/alertTime';

// The log shows the browser's own clock, and "today" and "yesterday" follow its day.

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const DATE = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'long' });
const WEEKDAY_DATE = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
const FULL_DATE = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const two = (value: number) => String(value).padStart(2, '0');

const minutesClock = (at: Date) => `${two(at.getHours())}:${two(at.getMinutes())}`;

/** "09:12:07" */
export function secondsClock(text: string): string {
  const at = parseServerTime(text);
  return `${minutesClock(at)}:${two(at.getSeconds())}`;
}

/** "09:12", for the freshness line, from a moment of this browser. */
export function clockOf(at: number): string {
  return minutesClock(new Date(at));
}

/** Whole calendar days from `at` to `now`. */
export function daysApart(text: string, now: Date): number {
  const midnight = (day: Date) => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  return Math.round((midnight(now) - midnight(parseServerTime(text))) / DAY_MS);
}

function dayName(text: string, now: Date): string {
  const apart = daysApart(text, now);
  if (apart === 0) {
    return t('time.today');
  }
  return apart === 1 ? t('time.yesterday') : DATE.format(parseServerTime(text));
}

const dayAndTime = (day: string, time: string) => fill(t('querylog.day_time'), { day, time });

/** "اليوم 09:12" and "أمس 14:32"; an older moment is its date alone. */
export function when(text: string, now: Date): string {
  return daysApart(text, now) <= 1 ? dayAndTime(dayName(text, now), minutesClock(parseServerTime(text))) : dayName(text, now);
}

/** The day and the minute of any moment, however old: a tick and the ends of a strip. */
export function stamp(text: string, now: Date): string {
  return dayAndTime(dayName(text, now), minutesClock(parseServerTime(text)));
}

/** The day and the second: one run. */
export function runStamp(text: string, now: Date): string {
  return dayAndTime(dayName(text, now), secondsClock(text));
}

/** A day alone, under a time that has no day of its own. */
export function shortDay(text: string, now: Date): string {
  return dayName(text, now);
}

/** The heading over a day of runs: "اليوم، 7 ديسمبر", and further back the weekday with the date. */
export function dayHeading(text: string, now: Date): string {
  const at = parseServerTime(text);
  return daysApart(text, now) <= 1 ? fill(t('querylog.day_row'), { day: dayName(text, now), date: DATE.format(at) }) : WEEKDAY_DATE.format(at);
}

/** The whole date and time, for a run's own detail. */
export function fullTime(text: string): string {
  return fill(t('querylog.day_row'), { day: FULL_DATE.format(parseServerTime(text)), date: secondsClock(text) });
}

/** "قبل 13 دقيقة" or "قبل ساعتين" within the day; further back, the moment itself. */
export function relative(text: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - parseServerTime(text).getTime()) / MINUTE_MS);
  if (minutes < 1) {
    return t('time.now');
  }
  if (minutes < 60) {
    return plural('time.ago_minutes', minutes, String(minutes));
  }
  if (daysApart(text, now) === 0) {
    const hours = Math.floor(minutes / 60);
    return plural('time.ago_hours', hours, String(hours));
  }
  return when(text, now);
}
