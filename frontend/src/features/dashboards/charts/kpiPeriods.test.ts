import { expect, test } from 'vitest';

import { computeKpiPeriods, type KpiPeriodOptions } from './kpiPeriods';

const february: KpiPeriodOptions = {
  start: '2024-02-01',
  endExclusive: '2024-03-01',
  executedAt: '2024-02-29T21:30Z',
  timeZone: 'UTC',
  coverage: { start: '2023-01-01', endExclusive: '2024-03-01' },
  comparison: 'previous',
};

function days(first: string, count: number, value: number | null) {
  return Array.from({ length: count }, (_, index) => ({
    label: new Date(Date.parse(first) + index * 86_400_000).toISOString().slice(0, 10),
    value,
  }));
}

const shipping = [
  ...days('2023-01-01', 59, 640),
  ...days('2023-03-01', 306, 900),
  ...days('2024-01-01', 31, 1000),
  ...days('2024-02-01', 29, 800),
];

const riyadh = 'Asia/Riyadh';
const costs = [
  ['UTC', 'previous', '2024-01-04', '2024-01-31', 28, 22400, 28000, -5600, -0.2, 'good'],
  [riyadh, 'previous', '2024-01-03', '2024-01-31', 29, 23200, 29000, -5800, -0.2, 'good'],
  ['UTC', 'year', '2023-02-01', '2023-02-28', 28, 22400, 17920, 4480, 0.25, 'bad'],
  [riyadh, 'year', '2023-02-01', '2023-02-28', 28, 22400, 17920, 4480, 0.25, 'bad'],
  ['UTC', 'custom', '2023-12-01', '2023-12-28', 28, 22400, 25200, -2800, -1 / 9, 'good'],
  [riyadh, 'custom', '2023-12-01', '2023-12-29', 29, 23200, 26100, -2900, -1 / 9, 'good'],
] as const;

for (const [timeZone, comparison, start, last, count, current, base, difference, change, tone] of costs) {
  test(`closed February shipping costs in ${timeZone} against ${comparison}`, () => {
    const options = { ...february, timeZone, comparison, customStart: '2023-12-01' };
    expect(computeKpiPeriods(shipping, options, 'down')).toMatchObject({
      status: 'ok',
      currentRange: { start: '2024-02-01', last: `2024-02-${count}`, endExclusive: count === 28 ? '2024-02-29' : '2024-03-01' },
      baseRange: { start, last },
      excluded: comparison === 'year' && timeZone === riyadh ? ['2024-02-29'] : [],
      days: count,
      current,
      base,
      difference,
      change,
      tone,
    });
  });
}

test('one absent base day invalidates the full comparison but keeps the current total and base dates', () => {
  const gap = shipping.filter(({ label }) => label !== '2024-01-20');
  expect(computeKpiPeriods(gap, february)).toMatchObject({
    status: 'missing_base', current: 22400, base: null, difference: null, change: null, tone: null,
    baseRange: { start: '2024-01-04', last: '2024-01-31', endExclusive: '2024-02-01' },
  });
});

test('explicit zeros have a difference and a tone but no ratio', () => {
  const zero = [...days('2024-01-04', 28, 0), ...days('2024-02-01', 28, 800)];
  expect(computeKpiPeriods(zero, february, 'down')).toMatchObject({
    status: 'zero_base', current: 22400, base: 0, difference: 22400, change: null, tone: 'bad',
  });
});

test('a lone leap day has no annual match, even when March data is present', () => {
  const options = { ...february, timeZone: riyadh, start: '2024-02-29', comparison: 'year' } as const;
  expect(computeKpiPeriods(shipping, options)).toEqual({ status: 'no_match', excluded: ['2024-02-29'] });
});

test('custom periods must start inside coverage and finish no later than the current start', () => {
  const options = { ...february, comparison: 'custom' } as const;
  for (const customStart of [undefined, '', '2023-02-29', '2023-12', '2023-10-10T00:00Z']) {
    expect(computeKpiPeriods(shipping, { ...options, customStart })).toEqual({ status: 'invalid_custom' });
  }
  expect(computeKpiPeriods(shipping, { ...options, customStart: '2022-12-31' })).toEqual({ status: 'out_of_coverage' });
  expect(computeKpiPeriods(shipping, { ...options, customStart: '2023-01-01' })).toMatchObject({ status: 'ok', base: 17920 });
  const adjacent = { ...options, customStart: '2024-01-04' };
  expect(computeKpiPeriods(shipping, adjacent)).toMatchObject({ status: 'ok', baseRange: { endExclusive: february.start } });
  expect(computeKpiPeriods(shipping, { ...adjacent, timeZone: riyadh })).toEqual({ status: 'overlap' });
});

test('the declared coverage must contain both closed periods, even if extra rows exist', () => {
  const coverage = { start: '2024-01-04', endExclusive: '2024-02-29' };
  const options = { ...february, coverage };
  expect(computeKpiPeriods(shipping, options)).toMatchObject({ status: 'ok' });
  expect(computeKpiPeriods(shipping, { ...options, timeZone: riyadh })).toEqual({ status: 'out_of_coverage' });
  expect(computeKpiPeriods(shipping, { ...options, comparison: 'year' })).toEqual({ status: 'out_of_coverage' });
  for (const start of ['2024-01-05', '2024-02-15', '2024-02-30', '']) {
    expect(computeKpiPeriods(shipping, { ...february, coverage: { ...coverage, start } })).toEqual({ status: 'out_of_coverage' });
  }
});

test('time and zone must identify one execution instant and a known board clock', () => {
  for (const timeZone of ['', 'Unknown/Time']) {
    expect(computeKpiPeriods(shipping, { ...february, timeZone })).toEqual({ status: 'invalid_time' });
  }
  for (const executedAt of ['', '2024-02-29', '2024-02-29T21:30', '2024-02-30T21:30Z', '2024-02-29T24:00Z']) {
    expect(computeKpiPeriods(shipping, { ...february, executedAt })).toEqual({ status: 'invalid_time' });
  }
  expect(computeKpiPeriods(shipping, { ...february, executedAt: '2024-03-01T00:30:00.000+03:00' }))
    .toEqual(computeKpiPeriods(shipping, february));
});

test('invalid ranges are distinct from a valid period waiting for its first local midnight', () => {
  for (const endExclusive of ['2024-01-31', '2024-02-01', '2024-02-30', '2024-2-3', '0000-01-01']) {
    expect(computeKpiPeriods(shipping, { ...february, endExclusive })).toEqual({ status: 'invalid_period' });
  }
  for (const executedAt of ['2024-01-31T00:00Z', '2024-02-01T23:59:59.999Z']) {
    expect(computeKpiPeriods(shipping, { ...february, executedAt })).toEqual({ status: 'waiting' });
  }
  expect(computeKpiPeriods(shipping, { ...february, executedAt: '2024-02-02T00:00Z' })).toMatchObject({
    days: 1, current: 800, base: 1000, currentRange: { last: '2024-02-01' },
  });
  expect(computeKpiPeriods(shipping, { ...february, executedAt: '2024-04-02T00:00Z' })).toMatchObject({
    days: 29, currentRange: { last: '2024-02-29', endExclusive: '2024-03-01' },
  });
});

for (const [start, endExclusive, before, midnight] of [
  ['2024-03-10', '2024-03-11', '2024-03-11T03:59:59Z', '2024-03-11T04:00Z'],
  ['2024-11-03', '2024-11-04', '2024-11-04T04:59:59Z', '2024-11-04T05:00Z'],
] as const) {
  test(`the DST day ${start} closes at the next New York midnight`, () => {
    const coverage = { start: '2024-01-01', endExclusive: '2025-01-01' };
    const options = { ...february, timeZone: 'America/New_York', start, endExclusive, coverage };
    const data = days('2024-01-01', 366, 1);
    expect(computeKpiPeriods(data, { ...options, executedAt: before })).toEqual({ status: 'waiting' });
    expect(computeKpiPeriods(data, { ...options, executedAt: midnight })).toMatchObject({
      status: 'ok', days: 1, current: 1, base: 1, change: 0, tone: 'flat',
    });
  });
}

const annual = {
  ...february,
  comparison: 'year',
  start: '2024-02-28',
  endExclusive: '2024-03-02',
  executedAt: '2025-03-03T00:00Z',
  coverage: { start: '2023-02-28', endExclusive: '2025-03-02' },
} as const;

test('an interior leap day in either year is an explicit gap, never a substitute for March 1', () => {
  const leap = [...days('2024-02-28', 1, 7), ...days('2024-03-01', 1, 11)];
  const rows = [...days('2023-02-28', 2, 2), ...leap, ...days('2025-02-28', 2, 3)];
  expect(computeKpiPeriods(rows, annual)).toMatchObject({
    status: 'ok', days: 2, current: 18, base: 4, excluded: ['2024-02-29'],
    currentRange: { start: '2024-02-28', last: '2024-03-01' },
    baseRange: { start: '2023-02-28', last: '2023-03-01', endExclusive: '2023-03-02' },
  });
  const next = { ...annual, start: '2025-02-28', endExclusive: '2025-03-02' };
  expect(computeKpiPeriods([...rows, ...days('2024-02-29', 1, 1000)], next)).toMatchObject({
    status: 'ok', days: 2, current: 6, base: 18, excluded: ['2024-02-29'],
    baseRange: { start: '2024-02-28', last: '2024-03-01' },
  });
  expect(computeKpiPeriods(rows.filter(({ label }) => label !== '2024-03-01'), next)).toMatchObject({
    status: 'missing_base', current: 6, base: null,
  });
});

test('starting on a leap day moves both first included dates to March 1 only for annual matching', () => {
  const rows = [...days('2023-03-01', 1, 6), ...days('2024-02-29', 1, 100), ...days('2024-03-01', 1, 2)];
  expect(computeKpiPeriods(rows, { ...annual, start: '2024-02-29' })).toMatchObject({
    days: 1, current: 2, base: 6, excluded: ['2024-02-29'],
    currentRange: { start: '2024-03-01' }, baseRange: { start: '2023-03-01' },
  });
  expect(computeKpiPeriods(rows, { ...annual, start: '2024-03-01', comparison: 'previous' })).toMatchObject({
    days: 1, current: 2, base: 100, excluded: [],
  });
});

test('a missing, null or non-finite day never contributes a partial sum or a zero', () => {
  const current = days('2024-02-01', 28, 4);
  const base = days('2024-01-04', 28, 1);
  for (const value of [null, NaN, Infinity]) {
    expect(computeKpiPeriods([...current, ...base.slice(1), ...days('2024-01-04', 1, value)], february)).toMatchObject({
      status: 'missing_base', current: 112, base: null, difference: null, change: null, tone: null,
    });
    expect(computeKpiPeriods([...base, ...current.slice(1), ...days('2024-02-01', 1, value)], february)).toMatchObject({
      status: 'missing_current', current: null, base: null, difference: null, change: null, tone: null,
    });
  }
  expect(computeKpiPeriods(current, february)).toMatchObject({ status: 'missing_base', current: 112 });
  expect(computeKpiPeriods([], february)).toMatchObject({ status: 'missing_current', current: null });
  expect(computeKpiPeriods([...base, ...current.slice(1)], february)).toMatchObject({ status: 'missing_current', current: null });
});

test('zero, negative and fractional totals use the raw difference and absolute base', () => {
  const options = { ...february, endExclusive: '2024-02-02' };
  const compare = (current: number, base: number) =>
    computeKpiPeriods([...days('2024-02-01', 1, current), ...days('2024-01-31', 1, base)], options);
  expect(compare(0, 0)).toMatchObject({ status: 'zero_base', current: 0, base: 0, difference: 0, change: null, tone: 'flat' });
  expect(compare(-5, 0)).toMatchObject({ status: 'zero_base', difference: -5, change: null, tone: 'bad' });
  expect(compare(0, 5)).toMatchObject({ status: 'ok', difference: -5, change: -1, tone: 'bad' });
  expect(compare(-1.25, -2)).toMatchObject({ status: 'ok', difference: 0.75, change: 0.375, tone: 'good' });
  expect(compare(Number.MAX_VALUE, -Number.MAX_VALUE)).toEqual({ status: 'overflow' });
  expect(compare(1, Number.MIN_VALUE)).toEqual({ status: 'overflow' });
});

test('the daily series must identify at most one row per real civil day', () => {
  for (const label of ['2024-01-31', '2024-02-01', '2023-02-29', '2024-01', '2024-02-01T12:00:00Z', '']) {
    expect(computeKpiPeriods([...shipping, { label, value: 1 }], february)).toEqual({ status: 'invalid_series' });
  }
});

test('each leap date is reported once even when it falls inside both multi-year ranges', () => {
  const options = { ...annual, start: '2024-02-28', endExclusive: '2025-03-02' };
  expect(computeKpiPeriods(days('2023-02-28', 733, 1), options)).toMatchObject({
    status: 'ok', excluded: ['2024-02-29'], days: 367, current: 367, base: 367,
  });
});

test('an interval of 800 days is allowed and the next day exceeds the query limit', () => {
  const rows = days('2020-01-01', 1602, 1);
  const options = {
    ...february, start: '2022-03-11', endExclusive: '2024-05-19',
    executedAt: '2024-05-21T00:00Z', coverage: { start: '2020-01-01', endExclusive: '2024-05-21' },
  };
  expect(computeKpiPeriods(rows, options)).toMatchObject({ status: 'ok', current: 800, base: 800, days: 800 });
  expect(computeKpiPeriods(rows, { ...options, endExclusive: '2024-05-20' })).toEqual({ status: 'invalid_period' });
});

test('decimal sums and differences never turn a tie into a movement', () => {
  const options = { ...february, endExclusive: '2024-02-03' };
  const rows = [
    ...days('2024-01-30', 1, 0.3), ...days('2024-01-31', 1, 0),
    ...days('2024-02-01', 1, 0.1), ...days('2024-02-02', 1, 0.2),
  ];
  expect(computeKpiPeriods(rows, options)).toMatchObject({
    status: 'ok', current: 0.3, base: 0.3, difference: 0, change: 0, tone: 'flat',
  });
  const prior = [...days('2024-01-30', 1, -0.3), ...days('2024-01-31', 1, 0.3)];
  expect(computeKpiPeriods([...prior, ...rows.slice(2)], options)).toMatchObject({
    status: 'zero_base', current: 0.3, base: 0, difference: 0.3, change: null,
  });
});

test('a change exactly on a percentage rounding boundary stays on that boundary', () => {
  const rows = [...days('2024-01-31', 1, 1), ...days('2024-02-01', 1, 1.0005)];
  const options = { ...february, endExclusive: '2024-02-02' };
  expect(computeKpiPeriods(rows, options)).toMatchObject({ status: 'ok', difference: 0.0005, change: 0.0005 });
});

test('trailing DECIMAL zeros do not change a ratio when the integer units exceed safe precision', () => {
  const options = { ...february, endExclusive: '2024-02-02' };
  const rows = [
    { label: '2024-01-31', value: '100.0000000000000000' },
    { label: '2024-02-01', value: '100.0500000000000000' },
  ];
  expect(computeKpiPeriods(rows, options)).toMatchObject({ status: 'ok', difference: 0.05, change: 0.0005 });
});

test('different DECIMAL scales keep the sign of the exact change against a negative base', () => {
  const options = { ...february, endExclusive: '2024-02-02' };
  for (const [current, difference, change, tone] of [
    ['-99.65', 0.35, 0.0035, 'good'],
    ['-100.35', -0.35, -0.0035, 'bad'],
    ['-100', 0, 0, 'flat'],
  ] as const) {
    const rows = [
      { label: '2024-01-31', value: '-100.000000000000000000' },
      { label: '2024-02-01', value: current },
    ];
    expect(computeKpiPeriods(rows, options)).toMatchObject({ status: 'ok', base: -100, difference, change, tone });
  }
});

test('a one-unit change remains visible when the scaled totals exceed safe integer precision', () => {
  const rows = [
    { label: '2024-01-31', value: '1000000000000000.0' },
    { label: '2024-02-01', value: '1000000000000000.1' },
  ];
  const options = { ...february, endExclusive: '2024-02-02' };
  expect(computeKpiPeriods(rows, options)).toMatchObject({ status: 'ok', difference: 0.1, change: 1e-16, tone: 'good' });
});
