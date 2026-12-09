import { expect, test } from 'vitest';

import { agoLabel, clockLabel, hourLabel, parseServerTime, whenLabel } from './alertTime';

const NOW = new Date('2026-12-06T17:20:00Z'); // 20:20 at +03:00

test('the server writes UTC without a zone', () => {
  expect(parseServerTime('2026-12-06 16:00:00').toISOString()).toBe('2026-12-06T16:00:00.000Z');
});

test('hours are written on a 12-hour clock with the Arabic day-part words', () => {
  expect(hourLabel(0)).toBe('12:00 ص');
  expect(hourLabel(8)).toBe('8:00 ص');
  expect(hourLabel(12)).toBe('12:00 م');
  expect(hourLabel(19)).toBe('7:00 م');
});

test('the clock is read in the server\'s offset', () => {
  expect(clockLabel(new Date('2026-12-06T16:00:00Z'), '+03:00')).toBe('7:00 م');
  expect(clockLabel(new Date('2026-12-06T05:05:00Z'), '+03:00')).toBe('8:05 ص');
});

test('a time is today, yesterday or a date, by the days of the server\'s zone', () => {
  expect(whenLabel('2026-12-06 16:00:00', NOW, '+03:00')).toBe('اليوم 7:00 م');
  expect(whenLabel('2026-12-05 16:00:00', NOW, '+03:00')).toBe('أمس 7:00 م');
  expect(whenLabel('2026-11-27 05:00:00', NOW, '+03:00')).toBe('27 نوفمبر');
  // 22:00 UTC on the 5th is already 01:00 on the 6th at +03:00.
  expect(whenLabel('2026-12-05 22:00:00', NOW, '+03:00')).toBe('اليوم 1:00 ص');
});

test('how long ago takes the plural of the unit', () => {
  expect(agoLabel('2026-12-06 17:19:40', NOW)).toBe('الآن');
  expect(agoLabel('2026-12-06 17:00:00', NOW)).toBe('قبل 20 دقيقة');
  expect(agoLabel('2026-12-06 17:18:00', NOW)).toBe('قبل دقيقتين');
  expect(agoLabel('2026-12-06 15:20:00', NOW)).toBe('قبل ساعتين');
  expect(agoLabel('2026-12-06 14:20:00', NOW)).toBe('قبل 3 ساعات');
  expect(agoLabel('2026-12-03 17:20:00', NOW)).toBe('قبل 3 أيام');
});
