import type { ReportSchedule } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { offsetMinutes } from '../../mail/relativeDates';

/** The part of a report that says when it goes out. */
export type Timing = Pick<ReportSchedule, 'cadence' | 'weekdays' | 'month_day' | 'hour'>;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
// A monthly report on day 28 is at most 31 days away, so three of them fit well inside this.
const LOOK_AHEAD_DAYS = 400;

function goesOut(timing: Timing, day: number): boolean {
  if (timing.cadence !== 'monthly') {
    // Day 0 of the epoch was a Thursday; 0 is Sunday, as the server counts.
    return timing.weekdays.includes((((day + 4) % 7) + 7) % 7);
  }
  const wanted = timing.month_day ?? 1;
  return new Date((day + (wanted === -1 ? 1 : 0)) * DAY_MS).getUTCDate() === (wanted === -1 ? 1 : wanted);
}

/**
 * The next `count` sends after `now`, by the server's own rule (dates/report.rs, `next_run`): the chosen hour
 * on each chosen day, by the clock of the server's offset. A draft with no day chosen has none.
 */
export function nextSends(timing: Timing, now: Date, offset: string, count: number): Date[] {
  const shift = offsetMinutes(offset) * 60_000;
  const local = now.getTime() + shift;
  const today = Math.floor(local / DAY_MS);
  const sends: Date[] = [];
  for (let day = today; day <= today + LOOK_AHEAD_DAYS && sends.length < count; day += 1) {
    const at = day * DAY_MS + timing.hour * HOUR_MS;
    if (at > local && goesOut(timing, day)) {
      sends.push(new Date(at - shift));
    }
  }
  return sends;
}

/** The server's calendar day of a moment, as a local date: `resolveDate` counts back from it. */
export function zoneDay(at: Date, offset: string): Date {
  const zone = new Date(at.getTime() + offsetMinutes(offset) * 60_000);
  return new Date(zone.getUTCFullYear(), zone.getUTCMonth(), zone.getUTCDate());
}

/** 0 is Sunday, as the server counts. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

const DAY_NAMES: readonly MessageKey[] = ['report.day.0', 'report.day.1', 'report.day.2', 'report.day.3', 'report.day.4', 'report.day.5', 'report.day.6'];

export function dayName(day: number): string {
  return t(DAY_NAMES[day] ?? 'report.day.0');
}

/** Three or more days in a row are said as a range; the rest are listed. */
export function isRun(days: readonly number[]): boolean {
  return days.length > 2 && days.every((day, index) => index === 0 || day === (days[index - 1] ?? 0) + 1);
}

/** "الأحد والثلاثاء والخميس", with a comma between the earlier ones in a language that writes them so. */
export function dayList(days: readonly number[]): string {
  const names = days.map(dayName);
  return names.reduce((text, name, index) => (index === 0 ? name : `${text}${index === names.length - 1 ? t('report.and') : t('alert.s.comma')}${name}`), '');
}

function daysWords(days: readonly number[]): string {
  return isRun(days) ? fill(t('report.day_range'), { from: dayName(days[0] ?? 0), to: dayName(days[days.length - 1] ?? 0) }) : dayList(days);
}

/** "أسبوعياً، الأحد", "يومياً، الأحد – الخميس", "شهرياً، آخر يوم": the rhythm as a list and a menu say it. */
export function shortCadence(timing: Timing): string {
  const rhythm = t(`report.cadence.${timing.cadence}`);
  const days = [...timing.weekdays].sort((a, b) => a - b);
  if (timing.cadence === 'monthly') {
    const day = timing.month_day === -1 ? t('report.month_last') : fill(t('report.month_day'), { day: String(timing.month_day ?? 1) });
    return `${rhythm}${t('alert.s.comma')}${day}`;
  }
  return days.length === 0 || days.length === 7 ? rhythm : `${rhythm}${t('alert.s.comma')}${daysWords(days)}`;
}
