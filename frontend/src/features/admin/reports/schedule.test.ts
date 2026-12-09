import { expect, test } from 'vitest';

import { nextSends, shortCadence, zoneDay, type Timing } from './schedule';

const daily = (weekdays: number[], hour = 8): Timing => ({ cadence: 'daily', weekdays, month_day: null, hour });
const weekly = (day: number, hour = 8): Timing => ({ cadence: 'weekly', weekdays: [day], month_day: null, hour });
const monthly = (month_day: number, hour = 9): Timing => ({ cadence: 'monthly', weekdays: [], month_day, hour });

const next = (timing: Timing, now: string, offset = '+00:00', count = 1) => nextSends(timing, new Date(now), offset, count).map((at) => at.toISOString().slice(0, 16));

test('the next send is the hour today if it is ahead, else on the next chosen day', () => {
  const week = daily([0, 1, 2, 3, 4], 9);
  expect(next(week, '2026-12-09T05:00:00Z')).toEqual(['2026-12-09T09:00']);
  // Thursday evening: Friday and Saturday are not chosen.
  expect(next(week, '2026-12-10T18:00:00Z')).toEqual(['2026-12-13T09:00']);
  // Never the present minute itself.
  expect(next(week, '2026-12-09T09:00:00Z')).toEqual(['2026-12-10T09:00']);
});

test('a weekly report keeps its day, counted by the server\'s clock', () => {
  expect(next(weekly(0), '2026-12-09T05:00:00Z', '+00:00', 3)).toEqual(['2026-12-13T08:00', '2026-12-20T08:00', '2026-12-27T08:00']);
  // 8:00 at +03:00 is 5:00 UTC.
  expect(next(weekly(0), '2026-12-09T05:00:00Z', '+03:00')).toEqual(['2026-12-13T05:00']);
});

test('a monthly report goes out on its day, or on the last day of each month', () => {
  expect(next(monthly(1), '2026-12-09T00:00:00Z', '+00:00', 2)).toEqual(['2027-01-01T09:00', '2027-02-01T09:00']);
  expect(next(monthly(-1), '2027-01-31T10:00:00Z', '+00:00', 2)).toEqual(['2027-02-28T09:00', '2027-03-31T09:00']);
});

test('with no day chosen there is no next send', () => {
  expect(next(daily([]), '2026-12-09T00:00:00Z')).toEqual([]);
});

test('the day of a send is the server\'s day, ready for counting the period back from it', () => {
  const day = zoneDay(new Date('2026-12-12T22:00:00Z'), '+03:00');
  expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2026, 11, 13]);
});

test('the short cadence names the rhythm and its days', () => {
  expect(shortCadence(daily([0, 1, 2, 3, 4, 5, 6]))).toBe('يومياً');
  expect(shortCadence(daily([0, 1, 2, 3, 4]))).toBe('يومياً، الأحد – الخميس');
  expect(shortCadence(daily([0, 2]))).toBe('يومياً، الأحد والثلاثاء');
  expect(shortCadence(weekly(0))).toBe('أسبوعياً، الأحد');
  expect(shortCadence(monthly(1))).toBe('شهرياً، يوم 1');
  expect(shortCadence(monthly(-1))).toBe('شهرياً، آخر يوم');
});
