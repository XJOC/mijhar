import { DATE_LOCALE, plural, t } from '../../i18n';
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
  const at = parseServerTime(text);
  const apart = dayNumber(now, offset) - dayNumber(at, offset);
  if (apart === 0 || apart === 1) {
    return `${apart === 0 ? t('time.today') : t('time.yesterday')} ${clockLabel(at, offset)}`;
  }
  return DATE_FORMAT.format(inZone(at, offset));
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
