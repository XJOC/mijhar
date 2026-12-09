import { plural, t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import type { Part } from '../alerts/alertSentence';
import { dayList, dayName, isRun, type Timing } from './schedule';

export interface ReportSentenceInput extends Timing {
  /** Those who receive it: a recipient who stopped it is not counted. */
  people: number;
  /** The period in words; null for a dashboard with no date filter. */
  period: string | null;
  paused: boolean;
}

const EVERY_DAY: readonly MessageKey[] = ['report.every_day.0', 'report.every_day.1', 'report.every_day.2', 'report.every_day.3', 'report.every_day.4', 'report.every_day.5', 'report.every_day.6'];

const say = (text: string): Part => ({ text, strong: false });
const set = (text: string): Part => ({ text, strong: true });

function weekdayWords(days: readonly number[]): string {
  if (days.length === 7) {
    return t('report.s.every_day');
  }
  if (days.length === 1) {
    return t(EVERY_DAY[days[0] ?? 0] ?? 'report.every_day.0');
  }
  if (isRun(days)) {
    return fill(t('report.s.every_day_range'), { from: dayName(days[0] ?? 0), to: dayName(days[days.length - 1] ?? 0) });
  }
  return fill(t('report.s.days'), { days: dayList(days) });
}

function rhythm(input: ReportSentenceInput): Part[] {
  if (input.cadence === 'monthly') {
    const day = input.month_day === -1 ? t('report.s.on_last') : fill(t('report.s.on_day'), { day: String(input.month_day ?? 1) });
    return [say(`${t('report.s.on')} `), set(day), say(` ${t('report.s.of_month')}`)];
  }
  const days = [...input.weekdays].sort((a, b) => a - b);
  return days.length === 0 ? [say(t('report.s.no_day'))] : [set(weekdayWords(days))];
}

/** "8:00 صباحاً", "12:00 ظهراً": the sentence says the half of the day in a word. */
export function longHour(hour: number): string {
  const key: MessageKey = hour === 0 ? 'report.hour.midnight' : hour === 12 ? 'report.hour.noon' : hour < 12 ? 'report.hour.am' : 'report.hour.pm';
  return fill(t(key), { time: `${String(hour % 12 === 0 ? 12 : hour % 12)}:00` });
}

/**
 * A report as one sentence built from its settings (The Schedule Sentence Rule): when it arrives, to how many,
 * and with which numbers. It heads the inspector and composes live in the editor.
 */
export function reportSentence(input: ReportSentenceInput): Part[] {
  const people = input.people === 0 ? [] : [say(` ${t('report.s.to')} `), set(plural('alert.people', input.people, String(input.people)))];
  const period = input.period === null ? [] : [say(`${t('report.s.with')} `), set(input.period)];
  return [
    say(`${t(input.paused ? 'report.s.paused' : 'report.s.arrives')} `),
    ...rhythm(input),
    say(` ${t('report.s.at')} `),
    set(longHour(input.hour)),
    ...people,
    ...period,
    say('.'),
    ...(input.people === 0 ? [say(` ${t('report.s.nobody')}`)] : []),
  ];
}
