import type { Better } from '../../../api/types';
import { isDateText } from '../../builder/validateText';
import { changeRatio, changeTone, type ChangeTone } from './kpi';
import { addValue, decimalText, pivotValue, type Decimal } from './pivotTotals';

type DayRange = { start: string; endExclusive: string };
type IncludedRange = DayRange & { last: string };
type DailyPoint = { label: string; value: number | string | null };

/** Civil YYYY-MM-DD bounds supplied separately from the rows. Execution requires a zone or offset. */
export type KpiPeriodOptions = DayRange & {
  executedAt: string;
  timeZone: string;
  coverage: DayRange;
  comparison: 'previous' | 'year' | 'custom';
  customStart?: string;
};

type MatchedDays = {
  currentRange: IncludedRange;
  baseRange: IncludedRange;
  days: number;
  excluded: string[];
};

type NoComparison =
  | { status: 'waiting' | 'invalid_period' | 'invalid_time' | 'invalid_custom' | 'overlap' | 'out_of_coverage' }
  | { status: 'no_match'; excluded: string[] };

type Missing = {
  base: null;
  difference: null;
  change: null;
  tone: null;
} & ({ status: 'missing_current'; current: null } | { status: 'missing_base'; current: number });

/** A signed ratio before display rounding. A zero base still has a difference and tone. */
type Compared = {
  current: number;
  difference: number;
  tone: ChangeTone;
} & ({ status: 'ok'; base: number; change: number } | { status: 'zero_base'; base: 0; change: null });

export type KpiPeriods =
  | NoComparison
  | { status: 'invalid_series' | 'truncated' | 'overflow' }
  | (MatchedDays & (Missing | Compared));

// UTC indexes the Gregorian calendar only. Local midnights can be 23 or 25 hours apart.
const DAY = 86_400_000;
const MAX_DAYS = 800;

function shift(day: string, count: number): string {
  return new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);
}

function distance(start: string, endExclusive: string): number {
  return (Date.parse(endExclusive) - Date.parse(start)) / DAY;
}

function validRange(range: DayRange): boolean {
  return isDateText(range.start) && isDateText(range.endExclusive) && range.start < range.endExclusive;
}

function range(start: string, endExclusive: string): IncludedRange {
  return { start, endExclusive, last: shift(endExclusive, -1) };
}

// A zone-less timestamp would silently choose the reader's clock. Date.parse also normalizes February 30.
const INSTANT = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

function boardDay({ executedAt, timeZone }: KpiPeriodOptions): string | null {
  if (!timeZone || !INSTANT.test(executedAt) || !isDateText(executedAt.slice(0, 10))) return null;
  const instant = Date.parse(executedAt);
  if (!Number.isFinite(instant)) return null;
  try {
    const format = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
    const today = `${parts.year?.padStart(4, '0')}-${parts.month}-${parts.day}`;
    return isDateText(today) ? today : null;
  } catch {
    return null;
  }
}

function previousYear(day: string): string {
  return String(Number(day.slice(0, 4)) - 1).padStart(4, '0') + day.slice(4);
}

// At most one candidate per covered year, even if all the rows for those years are missing.
function leapDays({ start, last }: IncludedRange): string[] {
  const excluded: string[] = [];
  for (let year = Number(start.slice(0, 4)); year <= Number(last.slice(0, 4)); year++) {
    const day = `${String(year).padStart(4, '0')}-02-29`;
    if (start <= day && day <= last && isDateText(day)) excluded.push(day);
  }
  return excluded;
}

function annualDays(closed: IncludedRange): MatchedDays | NoComparison {
  const excluded = leapDays(closed);
  const days = distance(closed.start, closed.endExclusive) - excluded.length;
  if (days === 0) return { status: 'no_match', excluded };

  // Match the first and last retained dates. Moving Feb 29 back a year directly would roll it into March.
  const start = closed.start.endsWith('-02-29') ? shift(closed.start, 1) : closed.start;
  const end = closed.last.endsWith('-02-29') ? closed.last : closed.endExclusive;
  const currentRange = range(start, end);
  const baseRange = range(previousYear(start), shift(previousYear(currentRange.last), 1));
  const gaps = new Set([...leapDays(baseRange), ...excluded]);
  return { currentRange, baseRange, days, excluded: [...gaps] };
}

function matchDays(options: KpiPeriodOptions): MatchedDays | NoComparison {
  if (!validRange(options) || distance(options.start, options.endExclusive) > MAX_DAYS) return { status: 'invalid_period' };
  const today = boardDay(options);
  if (today === null) return { status: 'invalid_time' };
  const { start, comparison, customStart, coverage } = options;
  const end = today < options.endExclusive ? today : options.endExclusive;
  if (end <= start) return { status: 'waiting' };
  if (!coverage || !validRange(coverage)) return { status: 'out_of_coverage' };

  const currentRange = range(start, end);
  if (comparison === 'year') {
    const annual = annualDays(currentRange);
    if ('status' in annual) return annual;
    if (annual.baseRange.start < coverage.start || annual.currentRange.endExclusive > coverage.endExclusive) {
      return { status: 'out_of_coverage' };
    }
    return annual;
  }

  const days = distance(start, end);
  let baseStart: string;
  if (comparison === 'custom') {
    if (!customStart || !isDateText(customStart)) return { status: 'invalid_custom' };
    if (distance(customStart, start) < days) return { status: 'overlap' };
    baseStart = customStart;
  } else if (comparison === 'previous') {
    if (distance(coverage.start, start) < days) return { status: 'out_of_coverage' };
    baseStart = shift(start, -days);
  } else {
    return { status: 'invalid_period' };
  }
  if (baseStart < coverage.start || end > coverage.endExclusive) return { status: 'out_of_coverage' };
  return { currentRange, baseRange: range(baseStart, shift(baseStart, days)), days, excluded: [] };
}

function total(values: ReadonlyMap<string, Decimal | null>, period: IncludedRange, annual: boolean): Decimal | null {
  let sum: Decimal | null = null;
  for (let day = period.start; day < period.endExclusive; day = shift(day, 1)) {
    if (annual && day.endsWith('-02-29')) continue;
    const value = values.get(day);
    if (value === null || value === undefined) return null;
    sum = addValue(sum, value);
  }
  return sum;
}

function subtract(a: Decimal, b: Decimal): Decimal {
  return addValue(a, { units: -b.units, scale: b.scale });
}

// The card accepts numbers. Reject totals that would print a different decimal after conversion.
function exactNumber(amount: Decimal): number | null {
  const value = Number(decimalText(amount));
  const converted = pivotValue(value);
  return converted !== undefined && subtract(amount, converted).units === 0n ? value : null;
}

function greatestCommonDivisor(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

// Subtraction already aligned the two scales. Reduce before conversion so trailing
// DECIMAL zeros cannot change which side of a rounding boundary the ratio falls on.
function periodChange(delta: Decimal, base: Decimal): number | null {
  const baseUnits = base.units * 10n ** BigInt(delta.scale - base.scale);
  const divisor = greatestCommonDivisor(delta.units, baseUnits);
  const reducedBase = baseUnits / divisor;
  const reducedDelta = delta.units / divisor;
  const previous = Number(reducedBase);
  const current = Number(reducedBase + reducedDelta);
  if (Number.isSafeInteger(current) && Number.isSafeInteger(previous)) return changeRatio(current, previous);

  // Nearby large totals may become the same number. Keep their exact difference.
  return Number(reducedDelta) / Math.abs(previous);
}

/** One authorized additive value per civil day. Missing rows and NULLs both invalidate that entire side. */
export function computeKpiPeriods(points: readonly DailyPoint[], options: KpiPeriodOptions, better: Better = 'up'): KpiPeriods {
  const matched = matchDays(options);
  if ('status' in matched) return matched;

  // Only the two closed ranges need storage, regardless of the supplied history.
  const values = new Map<string, Decimal | null>();
  for (const { label, value } of points) {
    if (!isDateText(label)) return { status: 'invalid_series' };
    if (label < matched.baseRange.start || label > matched.currentRange.last) continue;
    if (label > matched.baseRange.last && label < matched.currentRange.start) continue;
    if (values.has(label)) return { status: 'invalid_series' };
    const decimal = pivotValue(value);
    if (typeof value === 'string' && decimal === undefined) return { status: 'invalid_series' };
    values.set(label, decimal ?? null);
  }
  const annual = options.comparison === 'year';
  const missing = { base: null, difference: null, change: null, tone: null };
  const currentSum = total(values, matched.currentRange, annual);
  if (currentSum === null) return { ...matched, ...missing, status: 'missing_current', current: null };
  const current = exactNumber(currentSum);
  if (current === null) return { status: 'overflow' };

  const baseSum = total(values, matched.baseRange, annual);
  if (baseSum === null) return { ...matched, ...missing, status: 'missing_base', current };
  const base = exactNumber(baseSum);
  const delta = subtract(currentSum, baseSum);
  const difference = exactNumber(delta);
  if (base === null || difference === null) return { status: 'overflow' };
  const tone = changeTone(difference, better);
  if (base === 0) return { ...matched, status: 'zero_base', current, base, difference, change: null, tone };

  const change = periodChange(delta, baseSum);
  if (change === null || !Number.isFinite(change)) return { status: 'overflow' };
  return { ...matched, status: 'ok', current, base, difference, change, tone };
}
