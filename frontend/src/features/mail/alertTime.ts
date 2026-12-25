import { DATE_LOCALE, inside, plural, t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { offsetMinutes } from './relativeDates';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The server's times are UTC, `YYYY-MM-DD HH:MM:SS` (PROJECT_PLAN.md, 009_alerts_reports.sql). */
export function parseServerTime(text: string): Date {
  return new Date(`${text.replace(' ', 'T')}Z`);
}

/** 0 to 23 as "8:00 ص" or "7:00 م", the way the designs write an alert's hour. */
export function hourLabel(hour: number): string {
  return `${String(hour % 12 === 0 ? 12 : hour % 12)}:00 ${hour < 12 ? t('time.am') : t('time.pm')}`;
}

/** The server's wall clock for a moment: the date shifted by its fixed offset, read as UTC. */
function inZone(date: Date, offset: string): Date {
  return new Date(date.getTime() + offsetMinutes(offset) * MINUTE_MS);
}

/** "7:00 م" or "8:05 ص", in the server's offset. */
export function clockLabel(date: Date, offset: string): string {
  const zone = inZone(date, offset);
  const hour = zone.getUTCHours();
  const minutes = String(zone.getUTCMinutes()).padStart(2, '0');
  return `${String(hour % 12 === 0 ? 12 : hour % 12)}:${minutes} ${hour < 12 ? t('time.am') : t('time.pm')}`;
}

function dayNumber(date: Date, offset: string): number {
  return Math.floor(inZone(date, offset).getTime() / DAY_MS);
}

const DATE_FORMAT = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "اليوم 7:00 م", "أمس 7:00 م", or "27 نوفمبر", by the days of the server's zone. */
export function whenLabel(text: string, now: Date, offset: string): string {
  return whenAt(parseServerTime(text), now, offset);
}

/** "اليوم", "أمس", "غداً", or "13 ديسمبر", with the year only when it differs from today's. */
export function dayLabel(at: Date, now: Date, offset: string): string {
  const apart = dayNumber(now, offset) - dayNumber(at, offset);
  if (apart === 0) {
    return t('time.today');
  }
  if (apart === 1) {
    return t('time.yesterday');
  }
  if (apart === -1) {
    return t('time.tomorrow');
  }
  const [then, today] = [inZone(at, offset), inZone(now, offset)];
  return then.getUTCFullYear() === today.getUTCFullYear() ? DATE_FORMAT.format(then) : `${DATE_FORMAT.format(then)} ${String(then.getUTCFullYear())}`;
}

/** The day and the hour of a server time, an older one with its hour too: "1 ديسمبر 9:00 ص". */
export function dateTimeLabel(text: string, now: Date, offset: string): string {
  const at = parseServerTime(text);
  return `${dayLabel(at, now, offset)} ${clockLabel(at, offset)}`;
}

/** `whenLabel` for a moment that is already a date. A time still to come keeps its hour: "غداً 9:00 ص", "8 ديسمبر 9:00 ص". */
export function whenAt(at: Date, now: Date, offset: string): string {
  const apart = dayNumber(now, offset) - dayNumber(at, offset);
  const clock = clockLabel(at, offset);
  if (apart === 0) {
    return `${t('time.today')} ${clock}`;
  }
  if (apart === 1) {
    return `${t('time.yesterday')} ${clock}`;
  }
  if (apart === -1) {
    return `${t('time.tomorrow')} ${clock}`;
  }
  const day = DATE_FORMAT.format(inZone(at, offset));
  return apart < 0 ? `${day} ${clock}` : day;
}

/**
 * A text with a moment in its `{when}`: "since today 8:14 AM". The word for a day keeps its capital only where it
 * opens the text, and the name of a month everywhere.
 */
export function withWhen(text: string, when: string, others: Readonly<Record<string, string>> = {}): string {
  const named = [t('time.today'), t('time.yesterday'), t('time.tomorrow')].some((day) => when.startsWith(day));
  return fill(text, { ...others, when: named && !text.startsWith('{when}') ? inside(when) : when });
}

/** "قبل 20 دقيقة", "قبل ساعتين", "قبل 3 أيام", or "الآن" for under a minute. */
export function agoLabel(text: string, now: Date): string {
  const apart = Math.max(0, now.getTime() - parseServerTime(text).getTime());
  if (apart < MINUTE_MS) {
    return t('time.now');
  }
  if (apart < HOUR_MS) {
    const minutes = Math.floor(apart / MINUTE_MS);
    return plural('time.ago_minutes', minutes, String(minutes));
  }
  if (apart < DAY_MS) {
    const hours = Math.floor(apart / HOUR_MS);
    return plural('time.ago_hours', hours, String(hours));
  }
  const days = Math.floor(apart / DAY_MS);
  return plural('time.ago_days', days, String(days));
}

const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86_400;

/**
 * The next `count` checks of an alert, by the server's own rule (dates.rs, `next_check`): every full hour for an
 * hourly alert, the chosen o'clock each day for a daily one, by the clock of the server's offset, always after `now`.
 */
export function nextChecks(frequency: 'hourly' | 'daily', hour: number | null, now: Date, offset: string, count: number): Date[] {
  const shift = offsetMinutes(offset) * 60;
  const local = Math.floor(now.getTime() / 1000) + shift;
  const first =
    frequency === 'daily' && hour !== null
      ? (() => {
          const today = Math.floor(local / SECONDS_PER_DAY) * SECONDS_PER_DAY + hour * SECONDS_PER_HOUR;
          return today > local ? today : today + SECONDS_PER_DAY;
        })()
      : (Math.floor(local / SECONDS_PER_HOUR) + 1) * SECONDS_PER_HOUR;
  const step = frequency === 'daily' && hour !== null ? SECONDS_PER_DAY : SECONDS_PER_HOUR;
  return Array.from({ length: count }, (_, index) => new Date((first + index * step - shift) * 1000));
}
