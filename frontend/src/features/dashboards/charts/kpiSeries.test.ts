import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { writesDays } from './dates';
import { formatCell, formatPercent } from './format';
import { changeTone } from './kpi';
import { computeKpiSeries, whenBefore, type KpiSeries } from './kpiSeries';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const visual: VisualConfig = { x: 'month', y: ['revenue'], money: [], kpi_mode: 'series' };
const months = result(
  ['month', 'revenue'],
  [
    ['2026-10', 1208100],
    ['2026-11', 1142700],
    ['2026-12', 1284500],
  ],
);

function series(from: QueryResult, config: VisualConfig = visual): KpiSeries {
  const computed = computeKpiSeries(from, config);
  if (!computed.ok) {
    throw new Error(`expected a series, got ${computed.problem.kind}`);
  }
  return computed.series;
}

test('a date column and a value column compare the last row with the one before', () => {
  const one = series(months);
  expect(one.last.label).toBe('2026-12');
  expect(one.previous?.label).toBe('2026-11');
  expect(one.last.shown).toBe('ديسمبر');
  expect(one.previous?.shown).toBe('نوفمبر');
  expect(one.change).toBeCloseTo((1284500 - 1142700) / 1142700);
  expect(one.points).toHaveLength(3);
});

test('the figure before is of a month or of a day, which some languages say with other words', () => {
  const when = (...dates: string[]) => {
    const one = series(result(['month', 'revenue'], dates.map((date, index) => [date, index + 1])));
    return one.previous === null ? null : whenBefore(one, one.previous);
  };
  const said = (key: 'kpi.in' | 'kpi.on', period: string) => t(key).replace('{period}', period);
  expect(when('2026-11', '2026-12')).toBe(said('kpi.in', 'نوفمبر'));
  expect(when('2026-11-01', '2026-12-01')).toBe(said('kpi.in', 'نوفمبر'));
  expect(when('2026-12-06', '2026-12-13')).toBe(said('kpi.on', '6 ديسمبر'));
  expect(writesDays(['2026-11', '2026-12'])).toBe(false);
  expect(writesDays(['2026-11-01', '2026-12-01'])).toBe(false);
  expect(writesDays(['2026-12-06', '2026-12-13'])).toBe(true);
});

test('rows are sorted by the date ascending in the browser, whatever order the query returned', () => {
  const unsorted = result(
    ['month', 'revenue'],
    [
      ['2026-12', 1284500],
      ['2026-10', 1208100],
      ['2026-11', 1142700],
    ],
  );
  expect(series(unsorted).points.map((point) => point.label)).toEqual(['2026-10', '2026-11', '2026-12']);
  expect(series(unsorted).last.value).toBe(1284500);
});

test('a series of one row shows the figure with no change and no problem', () => {
  const one = series(result(['month', 'revenue'], [['2026-12', 1284500]]));
  expect(one.previous).toBeNull();
  expect(one.change).toBeNull();
  expect(one.last.value).toBe(1284500);
});

test('a NULL last value has no change; a NULL before it has none either', () => {
  expect(series(result(['month', 'revenue'], [['2026-11', 100], ['2026-12', null]])).change).toBeNull();
  expect(series(result(['month', 'revenue'], [['2026-11', null], ['2026-12', 100]])).change).toBeNull();
});

test('DECIMAL text keeps its digits in the figure and in the compared value', () => {
  const decimals = series(result(['month', 'revenue'], [['2026-11', '1142700.50'], ['2026-12', '1284500.00']]));
  expect(formatCell(decimals.last.cell)).toBe('1,284,500.00');
  expect(formatCell(decimals.previous?.cell ?? null)).toBe('1,142,700.50');
  expect(decimals.decimals).toBe(2);
  expect(decimals.change).toBeCloseTo((1284500 - 1142700.5) / 1142700.5);
});

test('the value column listed in money makes the figure an amount', () => {
  expect(series(months, { ...visual, money: ['revenue'] }).money).toBe(true);
  expect(series(months).money).toBe(false);
});

test('days and date-times are dates too', () => {
  const days = series(result(['day', 'orders'], [['2026-12-01', 4], ['2026-12-02T09:30:00', 6]]), { ...visual, x: 'day', y: ['orders'] });
  expect(days.last.value).toBe(6);
});

test('a date or value column left empty is picked from the result', () => {
  const saved = computeKpiSeries(months, visual);
  expect(saved.ok).toBe(true);
  expect(computeKpiSeries(months, { ...visual, x: null })).toEqual(saved);
  expect(computeKpiSeries(months, { ...visual, y: [] })).toEqual(saved);
  expect(computeKpiSeries(months, { ...visual, x: null, y: [] })).toEqual(saved);
});

test('a result with no column to pick, or a value column count other than one, asks for a date column and one value column', () => {
  const problem = { ok: false, problem: { kind: 'kpi_series_columns' } };
  expect(computeKpiSeries(result(['month'], [['2026-12']]), { ...visual, x: null, y: [] })).toEqual(problem);
  expect(computeKpiSeries(months, { ...visual, y: ['revenue', 'revenue'] })).toEqual(problem);
});

test('an x column that is not dates asks for a date column', () => {
  const names = result(['city', 'revenue'], [['الرياض', 10], ['جدة', 20]]);
  expect(computeKpiSeries(names, { ...visual, x: 'city' })).toEqual({ ok: false, problem: { kind: 'kpi_series_columns' } });
});

test('a column the result does not have is named, and an empty result is empty', () => {
  expect(computeKpiSeries(months, { ...visual, y: ['gone'] })).toEqual({ ok: false, problem: { kind: 'missing_column', column: 'gone' } });
  expect(computeKpiSeries(result(['month', 'revenue'], []), visual)).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('better decides the tone of the change: a rise is good going up, a fall is good going down', () => {
  expect(changeTone(0.1, 'up')).toBe('good');
  expect(changeTone(-0.1, 'up')).toBe('bad');
  expect(changeTone(-0.1, 'down')).toBe('good');
  expect(changeTone(0.1, 'down')).toBe('bad');
  expect(changeTone(0, 'up')).toBe('flat');
  expect(changeTone(0, 'down')).toBe('flat');
});

const twoDays = {
  start: '2024-02-01',
  endExclusive: '2024-02-03',
  executedAt: '2024-02-03T00:00Z',
  timeZone: 'UTC',
  coverage: { start: '2024-01-30', endExclusive: '2024-02-03' },
  comparison: 'previous',
} as const;

test('without explicit periods the last two points still compare across a gap', () => {
  const sparse = result(['month', 'revenue'], [['2024-02-02', 9], ['2024-01-31', 6]]);
  expect(computeKpiSeries(sparse, visual)).toMatchObject({
    ok: true, series: { last: { value: 9 }, previous: { value: 6 }, change: 0.5 },
  });
  expect(computeKpiSeries(sparse, visual, twoDays)).toMatchObject({
    ok: true, periods: { status: 'missing_current', current: null, change: null },
  });
});

const daily = result(
  ['day', 'cost'],
  [
    ['2024-02-03', '100.00'],
    ['2024-02-02', '3.50'],
    ['2024-01-31', '5.25'],
    ['2024-02-01', '2.50'],
    ['2024-01-30', '2.75'],
  ],
);
const dailyVisual: VisualConfig = { ...visual, x: 'day', y: ['cost'], money: ['cost'], better: 'down' };

test('explicit periods compare sums of unordered daily decimals and respect better, money and scale', () => {
  const computed = computeKpiSeries(daily, dailyVisual, twoDays);
  expect(computed).toMatchObject({
    ok: true, money: true, decimals: 2,
    periods: { status: 'ok', days: 2, current: 6, base: 8, difference: -2, change: -0.25, tone: 'good' },
  });
  expect(computed).not.toHaveProperty('series');
  expect(computeKpiSeries(daily, { ...dailyVisual, better: 'up' }, twoDays)).toMatchObject({
    ok: true, periods: { difference: -2, change: -0.25, tone: 'bad' },
  });
});

test('a null day value or no rows gives no partial sum, while explicit zero is retained', () => {
  const current = [['2024-02-01', 3], ['2024-02-02', 1]];
  for (const value of [null, 0]) {
    const rows = [...current, ['2024-01-30', 0], ['2024-01-31', value]];
    const computed = computeKpiSeries(result(daily.columns, rows), dailyVisual, twoDays);
    const expected = value === null
      ? { status: 'missing_base', current: 4, base: null, difference: null, change: null, tone: null }
      : { status: 'zero_base', current: 4, base: 0, difference: 4, change: null, tone: 'bad' };
    expect(computed).toMatchObject({ ok: true, periods: expected });
  }
  expect(computeKpiSeries(result(daily.columns, []), dailyVisual, twoDays)).toMatchObject({
    ok: true, periods: { status: 'missing_current', current: null },
  });
});

test('truncated, ambiguous or non-daily series cannot fall back to comparing the latest points', () => {
  const truncated = computeKpiSeries({ ...daily, truncated: true }, dailyVisual, twoDays);
  expect(truncated.ok && truncated.periods).toEqual({ status: 'truncated' });
  for (const label of [null, '2024-01-31', '2024-02', '2024-02-01T09:30:00', '2024-02-30']) {
    const input = result(daily.columns, [...daily.rows, [label, 3]]);
    const computed = computeKpiSeries(input, dailyVisual, twoDays);
    expect(computed.ok && computed.periods).toEqual({ status: 'invalid_series' });
  }
});

test('a configured comparison requires explicit, unambiguous date and value columns', () => {
  const problem = { ok: false, problem: { kind: 'kpi_series_columns' } };
  for (const config of [{ x: null }, { y: [] }, { y: ['day'] }, { y: ['day', 'cost'] }]) {
    expect(computeKpiSeries(daily, { ...dailyVisual, ...config }, twoDays)).toEqual(problem);
  }
  expect(computeKpiSeries({ ...daily, columns: ['day', 'cost', 'cost'] }, dailyVisual, twoDays)).toEqual(problem);
  expect(computeKpiSeries(daily, { ...dailyVisual, x: 'gone' }, twoDays)).toEqual({
    ok: false, problem: { kind: 'missing_column', column: 'gone' },
  });
});

test('the period card receives the numeric scale even for ordinary numbers', () => {
  for (const [value, decimals] of [[30, 0], [30.25, 2], ['30.200', 3]] as const) {
    const input = result(daily.columns, [['2024-02-01', value], ['2024-02-02', 4]]);
    expect(computeKpiSeries(input, dailyVisual, twoDays)).toMatchObject({ ok: true, decimals, periods: { status: 'missing_base' } });
  }
});

test('malformed measures are not an authorized daily series', () => {
  for (const value of ['unknown', '', true]) {
    const input = result(daily.columns, [['2024-02-01', value], ['2024-02-02', 4]]);
    const computed = computeKpiSeries(input, dailyVisual, twoDays);
    expect(computed.ok && computed.periods).toEqual({ status: 'invalid_series' });
  }
});

test('the daily series preserves exact DECIMAL cells until the sums can be represented safely', () => {
  const comparison = (value: string) => {
    const rows = [['2024-02-01', '9007199254740993.25'], ['2024-02-02', value]];
    const computed = computeKpiSeries(result(daily.columns, rows), dailyVisual, twoDays);
    return computed.ok && computed.periods;
  };
  expect(comparison('-9007199254740993.00')).toMatchObject({ status: 'missing_base', current: 0.25 });
  expect(comparison('0')).toEqual({ status: 'overflow' });
});

test('the board contract restricts a DATE series to UTC and Riyadh', () => {
  const unsupported = computeKpiSeries(daily, dailyVisual, { ...twoDays, timeZone: 'America/New_York' });
  expect(unsupported.ok && unsupported.periods).toEqual({ status: 'invalid_time' });
  const supported = computeKpiSeries(daily, dailyVisual, { ...twoDays, timeZone: 'Asia/Riyadh' });
  expect(supported.ok && supported.periods.status).toBe('ok');
});

test('a period-marked response or card cannot use the two-argument fallback without proof', () => {
  const period = {
    from: 'start', to: 'end', time_zone: 'UTC', comparison: 'previous',
    coverage_start: '2024-01-30', coverage_end: '2024-02-02',
  } as const;
  const configured = { ...dailyVisual, period };
  const response = { ...daily, period: twoDays };
  expect(computeKpiSeries(response, dailyVisual).ok).toBe(false);
  expect(computeKpiSeries(daily, configured).ok).toBe(false);
  expect(computeKpiSeries(response, configured).ok).toBe(false);
  expect(computeKpiSeries(response, configured, response.period)).toMatchObject({ ok: true, periods: { status: 'ok' } });
});

test('a period comparison requires series mode and a scale the card can display', () => {
  expect(computeKpiSeries(daily, { ...dailyVisual, kpi_mode: 'single' }, twoDays).ok).toBe(false);
  const input = result(daily.columns, [['2024-02-01', '0.' + '0'.repeat(101)], ['2024-02-02', 4]]);
  const computed = computeKpiSeries(input, dailyVisual, twoDays);
  expect(computed.ok && computed.periods).toEqual({ status: 'overflow' });
});

test('trailing zeros preserve the amount scale without changing the rounded percentage', () => {
  for (const decimals of [2, 14, 30]) {
    const suffix = '0'.repeat(decimals - 2);
    const rows = [
      ['2024-01-30', '50.00' + suffix], ['2024-01-31', '50.00' + suffix],
      ['2024-02-01', '50.00' + suffix], ['2024-02-02', '50.35' + suffix],
    ];
    const computed = computeKpiSeries(result(daily.columns, rows), dailyVisual, twoDays);
    if (!computed.ok || computed.periods.status !== 'ok') throw new Error('expected a complete comparison');
    expect(computed.decimals).toBe(decimals);
    expect(computed.periods.difference).toBe(0.35);
    expect(formatPercent(computed.periods.change)).toBe('+0.4%');
    expect(computed.periods.change).toBe(0.0035);
  }
});
