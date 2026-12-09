import type { DashboardFilter } from '../../api/types';
import { DATE_LOCALE, t, type MessageKey } from '../../i18n';

/**
 * A ready-made period is written into the link as relative dates the server
 * moves with the day (PROJECT_PLAN, section 8: `@day:N`, `@month:N`,
 * `@month_end:N`), so a shared link keeps meaning "the last 30 days".
 */
export interface Preset {
  id: string;
  label: MessageKey;
  from: string;
  to: string;
}

export const PRESETS: readonly Preset[] = [
  { id: 'today', label: 'period.today', from: '@day:0', to: '@day:0' },
  { id: 'yesterday', label: 'period.yesterday', from: '@day:1', to: '@day:1' },
  { id: 'last_7', label: 'period.last_7', from: '@day:6', to: '@day:0' },
  { id: 'last_30', label: 'period.last_30', from: '@day:29', to: '@day:0' },
  { id: 'last_90', label: 'period.last_90', from: '@day:89', to: '@day:0' },
  { id: 'this_month', label: 'period.this_month', from: '@month:0', to: '@day:0' },
  { id: 'last_month', label: 'period.last_month', from: '@month:1', to: '@month_end:1' },
];

/** The two date filters a dashboard shows as one chip. */
export interface PeriodPair {
  from: DashboardFilter;
  to: DashboardFilter;
}

/** The first filter whose `range_to` names a date filter of the dashboard; later pairs are ignored (the server allows one). */
export function findPeriod(filters: readonly DashboardFilter[]): PeriodPair | null {
  for (const from of filters) {
    const to = from.range_to === undefined ? undefined : filters.find((filter) => filter.name === from.range_to);
    if (from.kind === 'date' && to !== undefined && to.kind === 'date' && to !== from) {
      return { from, to };
    }
  }
  return null;
}

export type PeriodState =
  | { kind: 'all' }
  | { kind: 'preset'; preset: Preset }
  | { kind: 'custom'; from: string; to: string };

/** What the two applied values mean: a preset by its exact words, nothing at all, or a custom period. */
export function readPeriod(from: string | undefined, to: string | undefined): PeriodState {
  const start = from ?? '';
  const end = to ?? '';
  if (start === '' && end === '') {
    return { kind: 'all' };
  }
  const preset = PRESETS.find((candidate) => candidate.from === start && candidate.to === end);
  return preset === undefined ? { kind: 'custom', from: start, to: end } : { kind: 'preset', preset };
}

const RELATIVE = /^@(day|month|month_end):(\d+)$/;

function iso(utc: number): string {
  return new Date(utc).toISOString().slice(0, 10);
}

/**
 * A value of a date filter as `YYYY-MM-DD`: a relative one counted from
 * `today` (the browser's own date, as the plan says), a plain one as it is.
 * Null for anything else. The server counts from its own offset, so the two
 * can differ for a few hours around midnight; this is for showing only.
 */
export function resolveDate(value: string, today: Date): string | null {
  const relative = RELATIVE.exec(value);
  if (relative === null) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  }
  const [year, month, day] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const count = Number(relative[2]);
  switch (relative[1]) {
    case 'day':
      return iso(Date.UTC(year, month, day - count));
    case 'month':
      return iso(Date.UTC(year, month - count, 1));
    default:
      return iso(Date.UTC(year, month - count + 1, 0));
  }
}

const dayFormat = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'long', timeZone: 'UTC' });

function parts(date: string): { day: string; month: string; year: string } {
  const moment = new Date(`${date}T00:00:00Z`);
  return { day: dayFormat.format(moment), month: monthFormat.format(moment), year: date.slice(0, 4) };
}

/**
 * "7 نوفمبر – 6 ديسمبر", or "1 – 31 أكتوبر" within a month, one day alone;
 * the year only when the two ends are in different years.
 */
export function formatSpan(start: string, end: string): string {
  const [a, b] = [parts(start), parts(end)];
  if (start === end) {
    return `${a.day} ${a.month}`;
  }
  if (a.year !== b.year) {
    return `${a.day} ${a.month} ${a.year} – ${b.day} ${b.month} ${b.year}`;
  }
  return a.month === b.month ? `${a.day} – ${b.day} ${b.month}` : `${a.day} ${a.month} – ${b.day} ${b.month}`;
}

/** The chip's words: the name of a preset and its dates, or the dates of a custom period. */
export function describePeriod(state: PeriodState, today: Date): { name: string; dates: string } {
  if (state.kind === 'all') {
    return { name: t('period.all_time'), dates: '' };
  }
  if (state.kind === 'preset') {
    const start = resolveDate(state.preset.from, today);
    const end = resolveDate(state.preset.to, today);
    return { name: t(state.preset.label), dates: start !== null && end !== null ? formatSpan(start, end) : '' };
  }
  const start = resolveDate(state.from, today);
  const end = resolveDate(state.to, today);
  if (start !== null && end !== null) {
    return { name: formatSpan(start, end), dates: '' };
  }
  const only = start ?? end;
  const known = only === null ? '' : formatSpan(only, only);
  return { name: known === '' ? t('period.custom') : t(start === null ? 'period.to_only' : 'period.from_only').replace('{date}', known), dates: '' };
}
