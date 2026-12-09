import { plural, t } from '../../i18n';

/**
 * One value of a date filter as the alert and report editors show it. The server takes `@day:N` (today
 * minus N days), `@month:N` (the first day of the month N months back) and `@month_end:N` (its last day)
 * next to a plain `YYYY-MM-DD` (PROJECT_PLAN.md, 2.25 and 2.26), and works them out at each run.
 */
export type DateChoice =
  | { kind: 'none' }
  | { kind: 'days'; n: number }
  | { kind: 'months'; n: number }
  | { kind: 'monthEnds'; n: number }
  | { kind: 'fixed'; date: string };

export const MAX_DAYS = 366;
export const MAX_MONTHS = 24;

const RELATIVE = /^@(day|month|month_end):(\d{1,3})$/;

/** The choice a filter's saved values stand for; a value the server would refuse stays as typed. */
export function parseDateValue(values: readonly string[] | undefined): DateChoice {
  const raw = values?.[0]?.trim() ?? '';
  if (raw === '') {
    return { kind: 'none' };
  }
  const match = RELATIVE.exec(raw);
  if (match === null) {
    return { kind: 'fixed', date: raw };
  }
  const n = Number(match[2]);
  if (match[1] === 'day') {
    return n <= MAX_DAYS ? { kind: 'days', n } : { kind: 'fixed', date: raw };
  }
  if (match[1] === 'month') {
    return n <= MAX_MONTHS ? { kind: 'months', n } : { kind: 'fixed', date: raw };
  }
  // The current month has not ended, so the server counts month ends from 1.
  return n >= 1 && n <= MAX_MONTHS ? { kind: 'monthEnds', n } : { kind: 'fixed', date: raw };
}

/** What the request carries for the choice: no value is an empty list, as the dashboard sends it. */
export function dateValue(choice: DateChoice): string[] {
  switch (choice.kind) {
    case 'none':
      return [];
    case 'days':
      return [`@day:${String(choice.n)}`];
    case 'months':
      return [`@month:${String(choice.n)}`];
    case 'monthEnds':
      return [`@month_end:${String(choice.n)}`];
    case 'fixed':
      return choice.date === '' ? [] : [choice.date];
  }
}

export type PresetId = 'none' | 'today' | 'yesterday' | 'days7' | 'days30' | 'days90' | 'month0' | 'month1' | 'monthEnd1' | 'days' | 'fixed';

/** The select's options, in the order they are shown. */
export const PRESET_IDS: readonly PresetId[] = ['none', 'today', 'yesterday', 'days7', 'days30', 'days90', 'month0', 'month1', 'monthEnd1', 'days', 'fixed'];

const DAY_PRESETS: Record<number, PresetId> = { 0: 'today', 1: 'yesterday', 7: 'days7', 30: 'days30', 90: 'days90' };

/** The option that stands for a choice; a day count with no option of its own is the custom "days". */
export function presetOf(choice: DateChoice): PresetId {
  switch (choice.kind) {
    case 'none':
      return 'none';
    case 'fixed':
      return 'fixed';
    case 'days':
      return DAY_PRESETS[choice.n] ?? 'days';
    case 'months':
      return choice.n === 0 ? 'month0' : 'month1';
    case 'monthEnds':
      return 'monthEnd1';
  }
}

const DEFAULT_CUSTOM_DAYS = 14;

/** What picking an option writes. The custom options keep what the person had typed, so switching back loses nothing. */
export function choiceOfPreset(id: PresetId, previous: DateChoice): DateChoice {
  switch (id) {
    case 'none':
      return { kind: 'none' };
    case 'today':
      return { kind: 'days', n: 0 };
    case 'yesterday':
      return { kind: 'days', n: 1 };
    case 'days7':
      return { kind: 'days', n: 7 };
    case 'days30':
      return { kind: 'days', n: 30 };
    case 'days90':
      return { kind: 'days', n: 90 };
    case 'month0':
      return { kind: 'months', n: 0 };
    case 'month1':
      return { kind: 'months', n: 1 };
    case 'monthEnd1':
      return { kind: 'monthEnds', n: 1 };
    case 'days':
      return previous.kind === 'days' ? previous : { kind: 'days', n: DEFAULT_CUSTOM_DAYS };
    case 'fixed':
      return previous.kind === 'fixed' ? previous : { kind: 'fixed', date: '' };
  }
}

/** The choice in words: "اليوم", "قبل 7 أيام", "أول الشهر الماضي", or the date itself. */
export function describeChoice(choice: DateChoice): string {
  switch (choice.kind) {
    case 'none':
      return t('rel.none');
    case 'fixed':
      return choice.date;
    case 'days':
      if (choice.n === 0) {
        return t('rel.today');
      }
      return choice.n === 1 ? t('rel.yesterday') : plural('rel.days_ago', choice.n, String(choice.n));
    case 'months':
      return choice.n === 0 ? t('rel.month0') : plural('rel.months_ago', choice.n, String(choice.n));
    case 'monthEnds':
      return plural('rel.month_ends_ago', choice.n, String(choice.n));
  }
}

const DAY_MS = 86_400_000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayNumber(date: string): number | null {
  const match = DATE.exec(date);
  if (match === null) {
    return null;
  }
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS;
}

/**
 * The day count that makes a fixed date follow today: a window copied from a dashboard keeps its
 * width and moves along with the days. Null for a date that is in the future, further back than the
 * server allows, or not a date.
 */
export function relativeFromFixed(date: string, today: string): DateChoice | null {
  const from = dayNumber(date);
  const to = dayNumber(today);
  if (from === null || to === null) {
    return null;
  }
  const n = to - from;
  return n >= 0 && n <= MAX_DAYS ? { kind: 'days', n } : null;
}

/** "+03:00" as minutes east of UTC; a value that is not an offset reads as UTC. */
export function offsetMinutes(offset: string): number {
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if (match === null) {
    return 0;
  }
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** Today's date, `YYYY-MM-DD`, where the server counts days: its fixed offset from UTC. */
export function todayIn(offset: string, now: Date): string {
  return new Date(now.getTime() + offsetMinutes(offset) * 60_000).toISOString().slice(0, 10);
}
