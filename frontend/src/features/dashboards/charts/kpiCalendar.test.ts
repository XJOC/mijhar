import { expect, test } from 'vitest';

import { computeKpiPeriods, type KpiPeriodOptions } from './kpiPeriods';

function point(label: string, value: number) {
  return { label, value };
}

// Fixed UTC cutoffs keep the expected dates independent of the implementation's zone conversion.
for (const [timeZone, cutoff, first, second, start, last, endExclusive] of [
  ['Europe/Berlin', '2024-03-31T22:00Z', '2024-03-28', '2024-03-29', '2024-03-30', '2024-03-31', '2024-04-01'],
  ['Europe/Berlin', '2024-10-27T23:00Z', '2024-10-24', '2024-10-25', '2024-10-26', '2024-10-27', '2024-10-28'],
  ['Australia/Lord_Howe', '2024-04-07T13:30Z', '2024-04-04', '2024-04-05', '2024-04-06', '2024-04-07', '2024-04-08'],
  ['Australia/Lord_Howe', '2024-10-06T13:00Z', '2024-10-03', '2024-10-04', '2024-10-05', '2024-10-06', '2024-10-07'],
  ['America/Santiago', '2024-09-08T04:00Z', '2024-09-04', '2024-09-05', '2024-09-06', '2024-09-07', '2024-09-08'],
] as const) {
  test(`${timeZone} closes ${last} and extends the previous period by exactly one civil day`, () => {
    const data = [point(endExclusive, 999), point(last, 20), point(start, 10), point(second, 4), point(first, 2)];
    const at = (executedAt: string) => computeKpiPeriods(data, {
      comparison: 'previous', start, endExclusive, timeZone, executedAt,
      coverage: { start: first, endExclusive },
    });
    expect(at(new Date(Date.parse(cutoff) - 1).toISOString())).toMatchObject({
      status: 'ok', days: 1, current: 10, base: 4,
      currentRange: { start, last: start, endExclusive: last },
      baseRange: { start: second, last: second, endExclusive: start },
    });
    expect(at(cutoff)).toMatchObject({
      status: 'ok', days: 2, current: 30, base: 6, difference: 24, change: 4,
      currentRange: { start, last, endExclusive },
      baseRange: { start: first, last: second, endExclusive: start },
    });
  });
}

test('both Havana midnights leave the custom period adjacent until the 25-hour day closes', () => {
  const data = [point('2024-11-01', 10), point('2024-11-02', 8), point('2024-11-03', 11)];
  const at = (executedAt: string) => computeKpiPeriods(data, {
    comparison: 'custom', customStart: '2024-11-01', timeZone: 'America/Havana', executedAt,
    start: '2024-11-02', endExclusive: '2024-11-04',
    coverage: { start: '2024-11-01', endExclusive: '2024-11-04' },
  });
  const first = at('2024-11-03T00:00-04:00');
  expect(first).toMatchObject({ status: 'ok', days: 1, current: 8, base: 10 });
  expect(at('2024-11-03T00:00-05:00')).toEqual(first);
  expect(at('2024-11-04T04:59:59.999Z')).toEqual(first);
  expect(at('2024-11-04T05:00Z')).toEqual({ status: 'overlap' });
});

const newYear: KpiPeriodOptions = {
  comparison: 'year',
  start: '2024-12-31',
  endExclusive: '2025-01-03',
  timeZone: 'Pacific/Chatham',
  executedAt: '2025-01-01T10:15Z',
  coverage: { start: '2023-12-31', endExclusive: '2025-01-02' },
};
const turnOfYear = [
  point('2023-12-31', 2), point('2024-01-01', 3), point('2024-01-02', 99),
  point('2024-12-31', 5), point('2025-01-01', 7), point('2025-01-02', 999),
];

test('Chatham matches December and January across the intervening leap year', () => {
  expect(computeKpiPeriods(turnOfYear, newYear)).toEqual({
    status: 'ok', days: 2, current: 12, base: 5, difference: 7, change: 1.4, tone: 'good', excluded: [],
    currentRange: { start: '2024-12-31', last: '2025-01-01', endExclusive: '2025-01-02' },
    baseRange: { start: '2023-12-31', last: '2024-01-01', endExclusive: '2024-01-02' },
  });
});

test('extra rows cannot fill a one-day coverage deficit at either annual boundary', () => {
  for (const coverage of [
    { ...newYear.coverage, start: '2024-01-01' },
    { ...newYear.coverage, endExclusive: '2025-01-01' },
  ]) {
    expect(computeKpiPeriods(turnOfYear, { ...newYear, coverage })).toEqual({ status: 'out_of_coverage' });
  }
});

const annual: KpiPeriodOptions = {
  comparison: 'year',
  start: '2025-02-27',
  endExclusive: '2025-03-02',
  executedAt: '2025-03-01T21:00Z',
  timeZone: 'Asia/Riyadh',
  coverage: { start: '2024-02-27', endExclusive: '2025-03-02' },
};
const charges = [
  point('2024-02-27', 0.3), point('2024-02-28', 0.2), point('2024-02-29', 100), point('2024-03-01', 0.1),
  point('2025-02-27', 0.1), point('2025-02-28', 0.2), point('2025-03-01', 0.3),
];

test('the same daily charges in a different order stay flat across the annual leap gap', () => {
  expect(computeKpiPeriods(charges, annual, 'down')).toMatchObject({
    status: 'ok', days: 3, excluded: ['2024-02-29'], difference: 0, change: 0, tone: 'flat',
  });
});

test('a refund cancelling all matched base charges leaves no annual percentage', () => {
  const data = [
    point('2024-02-27', 0.1), point('2024-02-28', 0.2), point('2024-03-01', -0.3),
    point('2025-02-27', 1), point('2025-02-28', 2), point('2025-03-01', 3),
  ];
  expect(computeKpiPeriods(data, annual, 'down')).toMatchObject({
    status: 'zero_base', days: 3, base: 0, current: 6, difference: 6, change: null, tone: 'bad',
  });
});

for (const [last, current, difference, change] of [
  [50.05, 100.05, 0.05, 0.0005],
  [50.35, 100.35, 0.35, 0.0035],
] as const) {
  test(`the annual ratio for ${current} against 100 stays on the rounding boundary at either scale`, () => {
    const data = [
      point('2024-02-27', 25), point('2024-02-28', 25), point('2024-03-01', 50),
      point('2025-02-27', 25), point('2025-02-28', 25), point('2025-03-01', last),
    ];
    const result = computeKpiPeriods(data, annual);
    expect(result).toMatchObject({ status: 'ok', current, base: 100, difference, change });
    // Trailing zeros in a DECIMAL column must not move the displayed percentage across the cutoff.
    const decimals = data.map(({ label, value }) => ({ label, value: value.toFixed(14) }));
    expect(computeKpiPeriods(decimals, annual)).toEqual(result);
  });
}

const february: KpiPeriodOptions = {
  start: '2024-02-01', endExclusive: '2024-03-01', executedAt: '2024-02-29T21:30Z',
  timeZone: 'Asia/Riyadh', comparison: 'year',
  coverage: { start: '2023-01-01', endExclusive: '2024-03-01' },
};

function monthRows(month: string, first: number, last: number, cost: number) {
  return Array.from({ length: last - first + 1 }, (_, index) =>
    point(`${month}-${String(first + index).padStart(2, '0')}`, cost));
}

// Only the additional base day required in Riyadh is absent from the first response.
for (const [comparison, base, extra, utcTotal, riyadhTotal, change] of [
  ['previous', monthRows('2024-01', 4, 31, 1000), point('2024-01-03', 1000), 28000, 29000, -0.2],
  ['custom', monthRows('2023-12', 1, 28, 900), point('2023-12-29', 900), 25200, 26100, -1 / 9],
] as const) {
  test(`${comparison} shipping needs ${extra.label} only after the board closes February 29`, () => {
    const options = { ...february, comparison, customStart: comparison === 'custom' ? '2023-12-01' : undefined };
    const rows = [...monthRows('2024-02', 1, 29, 800), ...base];
    expect(computeKpiPeriods(rows, { ...options, timeZone: 'UTC' }, 'down')).toMatchObject({
      status: 'ok', days: 28, current: 22400, base: utcTotal, change, tone: 'good',
    });
    expect(computeKpiPeriods(rows, options, 'down')).toMatchObject({
      status: 'missing_base', days: 29, current: 23200, base: null, difference: null, change: null, tone: null,
    });
    expect(computeKpiPeriods([...rows, extra], options, 'down')).toMatchObject({
      status: 'ok', days: 29, current: 23200, base: riyadhTotal, change, tone: 'good',
    });
  });
}

test('the absent February 29 shipping row is still open in UTC and excluded only in annual Riyadh totals', () => {
  const current = monthRows('2024-02', 1, 28, 800);
  const rows = [...monthRows('2023-02', 1, 28, 640), ...current];
  const utc = computeKpiPeriods(rows, { ...february, timeZone: 'UTC' }, 'down');
  expect(utc).toMatchObject({
    status: 'ok', days: 28, current: 22400, base: 17920, difference: 4480, change: 0.25, tone: 'bad', excluded: [],
  });
  expect(computeKpiPeriods(rows, february, 'down')).toEqual({ ...utc, excluded: ['2024-02-29'] });
  const previous = { ...february, comparison: 'previous' } as const;
  expect(computeKpiPeriods([...current, ...monthRows('2024-01', 3, 31, 1000)], previous, 'down')).toMatchObject({
    status: 'missing_current', current: null, base: null, difference: null, change: null, tone: null,
  });
});

test('an annual selection starting February 29 has two distinct empty responses before the first pair', () => {
  const options = {
    ...february, start: '2024-02-29', endExclusive: '2024-03-04',
    coverage: { start: '2023-03-01', endExclusive: '2024-03-02' },
  };
  expect(computeKpiPeriods([], { ...options, executedAt: '2024-02-29T20:59:59.999999Z' }))
    .toEqual({ status: 'waiting' });
  expect(computeKpiPeriods([], { ...options, executedAt: '2024-02-29T21:00:00Z' }))
    .toEqual({ status: 'no_match', excluded: ['2024-02-29'] });
  const pair = [point('2023-03-01', 7), point('2024-03-01', 21)];
  expect(computeKpiPeriods(pair, { ...options, executedAt: '2024-03-01T21:00:00Z' })).toMatchObject({
    status: 'ok', days: 1, current: 21, base: 7, excluded: ['2024-02-29'],
  });
  expect(computeKpiPeriods(pair, { ...options, executedAt: '2024-03-02T21:00:00Z' }))
    .toEqual({ status: 'out_of_coverage' });
});

test('one union of rows serves both overlapping 800-day windows without a leap row', () => {
  const options: KpiPeriodOptions = {
    comparison: 'year', timeZone: 'UTC', executedAt: '2027-03-12T00:00Z',
    start: '2025-01-01', endExclusive: '2027-03-12',
    coverage: { start: '2024-01-01', endExclusive: '2027-03-12' },
  };
  // The source omits February 29 and sends shared dates only once.
  const monthEnds = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const years = [2024, 2025, 2026].flatMap((year, index) =>
    monthEnds.flatMap((last, month) => monthRows(`${year}-${String(month + 1).padStart(2, '0')}`, 1, last, index + 1)));
  const rows = [
    ...years, ...monthRows('2027-01', 1, 31, 4), ...monthRows('2027-02', 1, 28, 4), ...monthRows('2027-03', 1, 11, 4),
  ];
  expect(computeKpiPeriods(rows, options)).toMatchObject({
    status: 'ok', days: 800, current: 2105, base: 1305, difference: 800, excluded: ['2024-02-29'],
    baseRange: { start: '2024-01-01', last: '2026-03-11', endExclusive: '2026-03-12' },
  });
  const gap = rows.filter(({ label }) => label !== '2026-03-11');
  expect(computeKpiPeriods(gap, options)).toMatchObject({
    status: 'missing_current', current: null, base: null, difference: null, change: null, tone: null,
  });
});
