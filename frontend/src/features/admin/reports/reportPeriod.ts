import { t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatSpan, resolveDate } from '../../dashboards/period';
import { describeChoice, parseDateValue } from '../../mail/relativeDates';

export const ROLLING_DAYS = [7, 30, 90] as const;
export type RollingDays = (typeof ROLLING_DAYS)[number];

export type CalendarPreset = 'today' | 'yesterday' | 'this_month' | 'last_month';

/**
 * What the two values of a report's period filters mean. A rolling period has two forms: up to the send
 * day, or up to the day before, which is the default for a report because it arrives before its day ends.
 */
export type PeriodChoice =
  | { kind: 'rolling'; days: RollingDays; excludeSendDay: boolean }
  | { kind: 'preset'; id: CalendarPreset }
  | { kind: 'all' }
  | { kind: 'dates'; from: string; to: string }
  | { kind: 'other'; from: string; to: string };

export const CALENDAR_VALUES: Record<CalendarPreset, readonly [string, string]> = {
  today: ['@day:0', '@day:0'],
  yesterday: ['@day:1', '@day:1'],
  this_month: ['@month:0', '@day:0'],
  last_month: ['@month:1', '@month_end:1'],
};

/** The two filter values a choice writes: the first day's, then the last day's. */
export function periodValues(choice: PeriodChoice): [string, string] {
  switch (choice.kind) {
    case 'rolling': {
      const [back, last] = choice.excludeSendDay ? [choice.days, 1] : [choice.days - 1, 0];
      return [`@day:${String(back)}`, `@day:${String(last)}`];
    }
    case 'preset':
      return [...CALENDAR_VALUES[choice.id]];
    case 'all':
      return ['', ''];
    case 'dates':
    case 'other':
      return [choice.from, choice.to];
  }
}

const DATE = /^(\d{4}-\d{2}-\d{2})?$/;

export function readPeriodChoice(from: string | undefined, to: string | undefined): PeriodChoice {
  const [start, end] = [from ?? '', to ?? ''];
  if (start === '' && end === '') {
    return { kind: 'all' };
  }
  const same = ([a, b]: readonly string[]) => a === start && b === end;
  for (const days of ROLLING_DAYS) {
    for (const excludeSendDay of [true, false]) {
      const choice = { kind: 'rolling', days, excludeSendDay } as const;
      if (same(periodValues(choice))) {
        return choice;
      }
    }
  }
  const id = (Object.keys(CALENDAR_VALUES) as CalendarPreset[]).find((preset) => same(CALENDAR_VALUES[preset]));
  if (id !== undefined) {
    return { kind: 'preset', id };
  }
  return DATE.test(start) && DATE.test(end) ? { kind: 'dates', from: start, to: end } : { kind: 'other', from: start, to: end };
}

/** The board's values as a new report takes them: a rolling period that counts today leaves the send day out. */
export function excludingSendDay(from: string, to: string): [string, string] {
  const choice = readPeriodChoice(from, to);
  return choice.kind === 'rolling' ? periodValues({ ...choice, excludeSendDay: true }) : [from, to];
}

const ROLLING_WORDS: Record<RollingDays, { plain: MessageKey; done: MessageKey }> = {
  7: { plain: 'report.period.last_7', done: 'report.period.last_7_done' },
  30: { plain: 'report.period.last_30', done: 'report.period.last_30_done' },
  90: { plain: 'report.period.last_90', done: 'report.period.last_90_done' },
};

const PRESET_WORDS: Record<CalendarPreset, MessageKey> = {
  today: 'report.period.today',
  yesterday: 'report.period.yesterday',
  this_month: 'report.period.this_month',
  last_month: 'report.period.last_month',
};

function sideWords(value: string): string {
  return describeChoice(parseDateValue([value]));
}

function datesWords(from: string, to: string): string {
  if (from !== '' && to !== '') {
    return formatSpan(from, to);
  }
  const only = from === '' ? to : from;
  return fill(t(from === '' ? 'period.to_only' : 'period.from_only'), { date: formatSpan(only, only) });
}

/** The period in words, for the sentence ("بأرقام آخر 7 أيام حتى أمس") and the tags. */
export function periodWords(from: string, to: string): string {
  const choice = readPeriodChoice(from, to);
  switch (choice.kind) {
    case 'rolling':
      return t(ROLLING_WORDS[choice.days][choice.excludeSendDay ? 'done' : 'plain']);
    case 'preset':
      return t(PRESET_WORDS[choice.id]);
    case 'all':
      return t('report.period.all');
    case 'dates':
      return datesWords(choice.from, choice.to);
    case 'other':
      return fill(t('report.period.range'), { from: sideWords(choice.from), to: sideWords(choice.to) });
  }
}

/** The dates the two values come to on one send day, "29 نوفمبر – 5 ديسمبر"; empty when either side is open. */
export function periodDates(from: string, to: string, sendDay: Date): string {
  const [start, end] = [resolveDate(from, sendDay), resolveDate(to, sendDay)];
  return start === null || end === null ? '' : formatSpan(start, end);
}
