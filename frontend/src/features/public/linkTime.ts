import type { PublicLink } from '../../api/types';
import { CLOCK_LOCALE, DATE_LOCALE } from '../../i18n';

/** A link not opened for this long is shown as stale in the Admin list (docs/design/share.md). */
export const STALE_DAYS = 30;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The server writes UTC as `YYYY-MM-DD HH:MM:SS`; NaN when a text is anything else. */
export function parseServerTime(text: string): number {
  return Date.parse(`${text.replace(' ', 'T')}Z`);
}

type TimedLink = Pick<PublicLink, 'created_at' | 'last_opened_at'>;

/** When the link was last used: its last open, or its creation when nobody opened it. */
function lastUse(link: TimedLink): number {
  return parseServerTime(link.last_opened_at ?? link.created_at);
}

export function isStale(link: TimedLink, now: number): boolean {
  return now - lastUse(link) >= STALE_DAYS * DAY;
}

/** Never opened, and old enough that waiting longer would not change that ("لم يُفتح قط"). */
export function wasNeverOpened(link: TimedLink, now: number): boolean {
  return link.last_opened_at === null && isStale(link, now);
}

export interface Age {
  value: number;
  unit: Intl.RelativeTimeFormatUnit;
}

/** `elapsed` milliseconds as the largest whole unit, negative because it is in the past. */
export function ageUnit(elapsed: number): Age {
  if (elapsed < MINUTE) {
    return { value: 0, unit: 'second' };
  }
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [30 * DAY, 'month'],
    [DAY, 'day'],
    [HOUR, 'hour'],
    [MINUTE, 'minute'],
  ];
  const [size, unit] = steps.find(([length]) => elapsed >= length) ?? [MINUTE, 'minute'];
  return { value: -Math.floor(elapsed / size), unit };
}

const relative = new Intl.RelativeTimeFormat(DATE_LOCALE, { numeric: 'auto' });

/** "قبل ساعتين", or "الآن" inside the first minute. */
export function ageWords(at: number, now: number): string {
  const { value, unit } = ageUnit(now - at);
  return relative.format(value, unit);
}

const day = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'long' });
const dayWithYear = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
const clock = new Intl.DateTimeFormat(CLOCK_LOCALE, { hour: '2-digit', minute: '2-digit' });

/** "2 ديسمبر", with the year when it is not this one. */
export function dayWords(at: number, now: number): string {
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return (sameYear ? day : dayWithYear).format(at);
}

/** The time of day, 24-hour, for the monospace cell. */
export function clockWords(at: number): string {
  return clock.format(at);
}
